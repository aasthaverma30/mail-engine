import { Client } from "@microsoft/microsoft-graph-client";
import "isomorphic-fetch";
import { readFile } from "fs/promises";
import type {
  MailboxConnector,
  OutgoingEmail,
  SendResult,
  FetchedMessage,
  MailFolderKind,
} from "./types";
import { refreshMicrosoftAccessToken } from "./microsoftOAuth";

export interface MicrosoftMailboxConfig {
  email: string;
  refreshToken: string; // already decrypted
}

/** Delegated scopes requested during the OAuth connect flow. */
export const MICROSOFT_OAUTH_SCOPES = [
  "offline_access",
  "Mail.Send",
  "Mail.ReadWrite",
  "User.Read",
];

function classifyFolder(folderDisplayName: string | undefined): MailFolderKind {
  const name = (folderDisplayName ?? "").toLowerCase();
  if (name.includes("junk")) return "spam";
  if (name === "inbox") return "inbox";
  return "other";
}

/**
 * Microsoft Graph connector for Outlook/Office 365 mailboxes. Needs
 * MICROSOFT_CLIENT_ID/SECRET/TENANT_ID configured and a per-mailbox refresh
 * token from the /api/mailboxes/microsoft connect flow.
 */
export class MicrosoftMailboxConnector implements MailboxConnector {
  private config: MicrosoftMailboxConfig;
  private clientPromise: Promise<Client>;

  constructor(config: MicrosoftMailboxConfig) {
    this.config = config;
    this.clientPromise = this.buildClient();
  }

  private async buildClient(): Promise<Client> {
    const result = await refreshMicrosoftAccessToken(this.config.refreshToken, MICROSOFT_OAUTH_SCOPES);
    return Client.init({
      authProvider: (done) => done(null, result.access_token),
    });
  }

  private async graph(): Promise<Client> {
    return this.clientPromise;
  }

  async send(email: OutgoingEmail): Promise<SendResult> {
    const client = await this.graph();
    const attachments = email.attachments
      ? await Promise.all(
          email.attachments.map(async (a) => ({
            "@odata.type": "#microsoft.graph.fileAttachment",
            name: a.filename,
            contentType: a.contentType ?? "application/octet-stream",
            contentBytes: (await readFile(a.localPath)).toString("base64"),
          }))
        )
      : undefined;
    const message = {
      subject: email.subject,
      body: { contentType: "HTML", content: email.html },
      toRecipients: [{ emailAddress: { address: email.to } }],
      ...(attachments ? { attachments } : {}),
      ...(email.inReplyToMessageId
        ? { internetMessageHeaders: [{ name: "In-Reply-To", value: email.inReplyToMessageId }] }
        : {}),
    };
    await client.api("/me/sendMail").post({ message, saveToSentItems: true });

    // Graph's sendMail doesn't return the sent message; look it up by subject
    // + recency in Sent Items to recover its internetMessageId for threading.
    const sent = await client
      .api("/me/mailFolders/sentitems/messages")
      .select("internetMessageId,subject,sentDateTime")
      .orderby("sentDateTime desc")
      .top(1)
      .get();
    const rfc822MessageId = sent.value?.[0]?.internetMessageId ?? `generated-${Date.now()}@local`;
    return { rfc822MessageId };
  }

  private toFetchedMessage(msg: Record<string, unknown>, folder: MailFolderKind): FetchedMessage | null {
    const from = (msg.from as { emailAddress?: { address?: string } } | undefined)?.emailAddress
      ?.address;
    const toRecipients = msg.toRecipients as
      | Array<{ emailAddress?: { address?: string } }>
      | undefined;
    const to = toRecipients?.[0]?.emailAddress?.address;
    const internetMessageId = msg.internetMessageId as string | undefined;
    if (!from || !internetMessageId) return null;
    const body = msg.body as { contentType?: string; content?: string } | undefined;
    return {
      rfc822MessageId: internetMessageId,
      from,
      to: to ?? this.config.email,
      subject: (msg.subject as string) ?? "",
      html: body?.contentType === "html" ? body.content : undefined,
      text: body?.contentType === "text" ? body.content : undefined,
      date: new Date((msg.receivedDateTime as string) ?? Date.now()),
      folder,
      uid: msg.id as string,
    };
  }

  async fetchRecent(sinceDate: Date): Promise<FetchedMessage[]> {
    const client = await this.graph();
    const iso = sinceDate.toISOString();
    const out: FetchedMessage[] = [];
    for (const [folderPath, kind] of [
      ["inbox", "inbox"],
      ["junkemail", "spam"],
    ] as const) {
      const res = await client
        .api(`/me/mailFolders/${folderPath}/messages`)
        .filter(`receivedDateTime ge ${iso}`)
        .select("id,subject,from,toRecipients,body,receivedDateTime,internetMessageId")
        .top(50)
        .get();
      for (const msg of res.value ?? []) {
        const fetched = this.toFetchedMessage(msg, kind);
        if (fetched) out.push(fetched);
      }
    }
    return out;
  }

  async findByMessageId(rfc822MessageId: string): Promise<FetchedMessage | null> {
    const client = await this.graph();
    const res = await client
      .api("/me/messages")
      .filter(`internetMessageId eq '${rfc822MessageId}'`)
      .select("id,subject,from,toRecipients,body,receivedDateTime,internetMessageId,parentFolderId")
      .top(1)
      .get();
    const msg = res.value?.[0];
    if (!msg) return null;
    // Resolve which well-known folder this landed in.
    const folder = await client.api(`/me/mailFolders/${msg.parentFolderId}`).get();
    return this.toFetchedMessage(msg, classifyFolder(folder?.displayName));
  }

  async markRead(uid: string): Promise<void> {
    const client = await this.graph();
    await client.api(`/me/messages/${uid}`).patch({ isRead: true });
  }

  async moveToInbox(uid: string): Promise<string> {
    const client = await this.graph();
    // Graph assigns the moved message a new id — callers must use it afterward.
    const moved = await client.api(`/me/messages/${uid}/move`).post({ destinationId: "inbox" });
    return moved?.id ?? uid;
  }

  async reply(original: FetchedMessage, bodyHtml: string, _bodyText: string): Promise<SendResult> {
    // Graph's /reply only accepts an HTML "comment" — bodyText is unused here
    // but kept in the signature to satisfy the shared MailboxConnector interface.
    const client = await this.graph();
    await client.api(`/me/messages/${original.uid}/reply`).post({
      comment: bodyHtml,
    });
    return this.findByMessageId(original.rfc822MessageId).then((m) => ({
      rfc822MessageId: m?.rfc822MessageId ?? `generated-${Date.now()}@local`,
    }));
  }

  async close(): Promise<void> {
    // Graph SDK uses plain HTTPS requests — nothing to release.
  }
}
