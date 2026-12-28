import { google } from "googleapis";
import MailComposer from "nodemailer/lib/mail-composer";
import type {
  MailboxConnector,
  OutgoingEmail,
  SendResult,
  FetchedMessage,
  MailFolderKind,
} from "./types";
import { getEnv } from "../env";

export interface GoogleMailboxConfig {
  email: string;
  refreshToken: string; // already decrypted
  accessToken?: string;
}

function oauthClient() {
  const env = getEnv();
  return new google.auth.OAuth2(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI);
}

/** Scopes requested during the OAuth connect flow (see api/mailboxes/google/*). */
export const GOOGLE_OAUTH_SCOPES = [
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/userinfo.email",
];

function base64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function classifyLabels(labelIds: string[] | undefined | null): MailFolderKind {
  if (!labelIds) return "unknown";
  if (labelIds.includes("SPAM")) return "spam";
  if (labelIds.includes("INBOX")) return "inbox";
  return "other";
}

/**
 * Gmail API connector. Needs GOOGLE_CLIENT_ID/SECRET configured and a
 * per-mailbox OAuth refresh token obtained via the /api/mailboxes/google
 * connect flow (see src/app/api/mailboxes/google/route.ts).
 */
export class GoogleMailboxConnector implements MailboxConnector {
  private config: GoogleMailboxConfig;
  private gmail;

  constructor(config: GoogleMailboxConfig) {
    this.config = config;
    const auth = oauthClient();
    auth.setCredentials({ refresh_token: config.refreshToken, access_token: config.accessToken });
    this.gmail = google.gmail({ version: "v1", auth });
  }

  // Uses nodemailer's MailComposer (bundled, no SMTP involved) just to build a
  // correct multipart RFC822 message — attachments need real MIME boundaries
  // that hand-rolled headers can't produce.
  private async buildRawMessage(email: OutgoingEmail): Promise<string> {
    const headers: Record<string, string> = { ...email.headers };
    if (email.inReplyToMessageId) {
      headers["In-Reply-To"] = email.inReplyToMessageId;
      headers["References"] = email.inReplyToMessageId;
    }
    const composer = new MailComposer({
      to: email.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      headers,
      attachments: email.attachments?.map((a) => ({
        filename: a.filename,
        path: a.localPath,
        contentType: a.contentType,
      })),
    });
    const buffer: Buffer = await new Promise((resolve, reject) => {
      composer.compile().build((err, message) => (err ? reject(err) : resolve(message)));
    });
    return base64url(buffer);
  }

  async send(email: OutgoingEmail): Promise<SendResult> {
    const res = await this.gmail.users.messages.send({
      userId: "me",
      requestBody: { raw: await this.buildRawMessage(email) },
    });
    const full = await this.gmail.users.messages.get({
      userId: "me",
      id: res.data.id!,
      format: "metadata",
      metadataHeaders: ["Message-ID"],
    });
    const messageIdHeader = full.data.payload?.headers?.find((h) => h.name === "Message-ID");
    return { rfc822MessageId: messageIdHeader?.value ?? res.data.id! };
  }

  private async toFetchedMessage(id: string): Promise<FetchedMessage | null> {
    const full = await this.gmail.users.messages.get({ userId: "me", id, format: "full" });
    const headers = full.data.payload?.headers ?? [];
    const get = (name: string) => headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value;
    const messageId = get("Message-ID");
    const from = get("From");
    const to = get("To");
    if (!messageId || !from) return null;

    let html: string | undefined;
    let text: string | undefined;
    const parts = full.data.payload?.parts ?? (full.data.payload ? [full.data.payload] : []);
    for (const part of parts) {
      const data = part.body?.data;
      if (!data) continue;
      const decoded = Buffer.from(data, "base64").toString("utf8");
      if (part.mimeType === "text/html") html = decoded;
      if (part.mimeType === "text/plain") text = decoded;
    }

    return {
      rfc822MessageId: messageId,
      inReplyTo: get("In-Reply-To") ?? undefined,
      from,
      to: to ?? this.config.email,
      subject: get("Subject") ?? "",
      html,
      text,
      date: new Date(Number(full.data.internalDate ?? Date.now())),
      folder: classifyLabels(full.data.labelIds),
      uid: id,
    };
  }

  async fetchRecent(sinceDate: Date): Promise<FetchedMessage[]> {
    const afterEpochSeconds = Math.floor(sinceDate.getTime() / 1000);
    const list = await this.gmail.users.messages.list({
      userId: "me",
      q: `after:${afterEpochSeconds} (in:inbox OR in:spam)`,
      maxResults: 50,
    });
    const ids = (list.data.messages ?? []).map((m) => m.id!).filter(Boolean);
    const out: FetchedMessage[] = [];
    for (const id of ids) {
      const msg = await this.toFetchedMessage(id);
      if (msg) out.push(msg);
    }
    return out;
  }

  async findByMessageId(rfc822MessageId: string): Promise<FetchedMessage | null> {
    const list = await this.gmail.users.messages.list({
      userId: "me",
      q: `rfc822msgid:${rfc822MessageId}`,
      maxResults: 1,
    });
    const id = list.data.messages?.[0]?.id;
    if (!id) return null;
    return this.toFetchedMessage(id);
  }

  async markRead(uid: string): Promise<void> {
    await this.gmail.users.messages.modify({
      userId: "me",
      id: uid,
      requestBody: { removeLabelIds: ["UNREAD"] },
    });
  }

  async moveToInbox(uid: string): Promise<string> {
    await this.gmail.users.messages.modify({
      userId: "me",
      id: uid,
      requestBody: { removeLabelIds: ["SPAM"], addLabelIds: ["INBOX"] },
    });
    return uid; // Gmail message ids are stable across label changes
  }

  async reply(original: FetchedMessage, bodyHtml: string, bodyText: string): Promise<SendResult> {
    return this.send({
      to: original.from,
      subject: original.subject.startsWith("Re:") ? original.subject : `Re: ${original.subject}`,
      html: bodyHtml,
      text: bodyText,
      inReplyToMessageId: original.rfc822MessageId,
    });
  }

  async close(): Promise<void> {
    // No persistent connection to release — REST client.
  }
}
