import nodemailer, { type Transporter } from "nodemailer";
import { ImapFlow, type FetchMessageObject } from "imapflow";
import { simpleParser } from "mailparser";
import type {
  MailboxConnector,
  OutgoingEmail,
  SendResult,
  FetchedMessage,
  MailFolderKind,
} from "./types";

export interface SmtpImapConfig {
  email: string;
  fromName?: string | null; // display name for the From header; a bare address is a spam signal
  password: string; // already decrypted by the caller
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  imapHost: string;
  imapPort: number;
}

// Common spam/junk folder names across providers. We try each until one opens.
const SPAM_FOLDER_CANDIDATES = ["Junk", "[Gmail]/Spam", "Spam", "Bulk Mail", "Junk E-mail"];
const SENT_FOLDER_CANDIDATES = ["Sent", "[Gmail]/Sent Mail", "Sent Items"];

export class SmtpImapConnector implements MailboxConnector {
  private transporter: Transporter;
  private config: SmtpImapConfig;
  private client: ImapFlow | null = null;

  constructor(config: SmtpImapConfig) {
    this.config = config;
    this.transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpSecure,
      auth: { user: config.email, pass: config.password },
    });
  }

  private async imap(): Promise<ImapFlow> {
    if (this.client && this.client.usable) return this.client;
    this.client = new ImapFlow({
      host: this.config.imapHost,
      port: this.config.imapPort,
      secure: true,
      auth: { user: this.config.email, pass: this.config.password },
      logger: false,
    });
    await this.client.connect();
    return this.client;
  }

  private async openFirstAvailable(candidates: string[]): Promise<string | null> {
    const client = await this.imap();
    for (const name of candidates) {
      try {
        await client.mailboxOpen(name);
        return name;
      } catch {
        // folder doesn't exist under this name on this provider, try the next
      }
    }
    return null;
  }

  async send(email: OutgoingEmail): Promise<SendResult> {
    const headers: Record<string, string> = { ...email.headers };
    if (email.inReplyToMessageId) {
      headers["In-Reply-To"] = email.inReplyToMessageId;
      headers["References"] = email.inReplyToMessageId;
    }
    const info = await this.transporter.sendMail({
      from: this.config.fromName ? { name: this.config.fromName, address: this.config.email } : this.config.email,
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
    const rfc822MessageId = info.messageId;
    await this.appendToSent(email.to, email.subject, email.html, rfc822MessageId, headers);
    return { rfc822MessageId };
  }

  private async appendToSent(
    to: string,
    subject: string,
    html: string,
    messageId: string,
    headers: Record<string, string>
  ): Promise<void> {
    // Best-effort: not every provider auto-saves SMTP-sent mail to Sent.
    // If this fails we still consider the send successful — threading/Unibox
    // for our own outbound mail reads from the Message table, not IMAP.
    try {
      const client = await this.imap();
      const folder = await this.openFirstAvailable(SENT_FOLDER_CANDIDATES);
      if (!folder) return;
      const extraHeaders = Object.entries(headers)
        .map(([k, v]) => `${k}: ${v}`)
        .join("\r\n");
      const raw =
        `From: ${this.config.email}\r\nTo: ${to}\r\nSubject: ${subject}\r\n` +
        `Message-ID: ${messageId}\r\n${extraHeaders ? extraHeaders + "\r\n" : ""}` +
        `Content-Type: text/html; charset=utf-8\r\n\r\n${html}`;
      await client.append(folder, raw, ["\\Seen"]);
    } catch {
      // ignore — see comment above
    }
  }

  private classifyFolder(name: string): MailFolderKind {
    if (name === "INBOX") return "inbox";
    if (SPAM_FOLDER_CANDIDATES.includes(name)) return "spam";
    return "other";
  }

  private async toFetchedMessage(
    msg: FetchMessageObject,
    folder: string
  ): Promise<FetchedMessage | null> {
    if (!msg.source) return null;
    const parsed = await simpleParser(msg.source);
    const from = parsed.from?.value?.[0]?.address;
    const toAddr = Array.isArray(parsed.to) ? parsed.to[0] : parsed.to;
    const to = toAddr?.value?.[0]?.address;
    if (!from || !parsed.messageId) return null;
    return {
      rfc822MessageId: parsed.messageId,
      inReplyTo: parsed.inReplyTo,
      from,
      to: to ?? this.config.email,
      subject: parsed.subject ?? "",
      html: typeof parsed.html === "string" ? parsed.html : undefined,
      text: parsed.text,
      date: parsed.date ?? new Date(),
      folder: this.classifyFolder(folder),
      uid: String(msg.uid),
    };
  }

  async fetchRecent(sinceDate: Date): Promise<FetchedMessage[]> {
    const client = await this.imap();
    const results: FetchedMessage[] = [];
    for (const folderName of ["INBOX", ...SPAM_FOLDER_CANDIDATES]) {
      try {
        await client.mailboxOpen(folderName);
      } catch {
        continue; // folder doesn't exist on this provider
      }
      const uids = await client.search({ since: sinceDate }, { uid: true });
      if (!uids || uids.length === 0) continue;
      // uid goes in the 3rd (options) argument, not merged into the query —
      // imapflow silently yields zero results instead of erroring otherwise.
      for await (const msg of client.fetch(uids, { source: true }, { uid: true })) {
        const fetched = await this.toFetchedMessage(msg, folderName);
        if (fetched) results.push(fetched);
      }
    }
    return results;
  }

  async findByMessageId(rfc822MessageId: string): Promise<FetchedMessage | null> {
    const client = await this.imap();
    for (const folderName of ["INBOX", ...SPAM_FOLDER_CANDIDATES]) {
      try {
        await client.mailboxOpen(folderName);
      } catch {
        continue;
      }
      const uids = await client.search(
        { header: { "message-id": rfc822MessageId } },
        { uid: true }
      );
      if (!uids || uids.length === 0) continue;
      for await (const msg of client.fetch(uids, { source: true }, { uid: true })) {
        const fetched = await this.toFetchedMessage(msg, folderName);
        if (fetched) return fetched;
      }
    }
    return null;
  }

  async markRead(uid: string): Promise<void> {
    const client = await this.imap();
    await client.messageFlagsAdd({ uid: Number(uid) }, ["\\Seen"], { uid: true });
  }

  async moveToInbox(uid: string): Promise<string> {
    const client = await this.imap();
    const result = await client.messageMove({ uid: Number(uid) }, "INBOX", { uid: true });
    // A move assigns the message a new UID in the destination mailbox — the
    // caller must use this one for any follow-up IMAP call, not the old uid.
    const newUid = result && result.uidMap ? result.uidMap.get(Number(uid)) : undefined;
    return newUid ? String(newUid) : uid;
  }

  async reply(
    original: FetchedMessage,
    bodyHtml: string,
    bodyText: string
  ): Promise<SendResult> {
    return this.send({
      to: original.from,
      subject: original.subject.startsWith("Re:") ? original.subject : `Re: ${original.subject}`,
      html: bodyHtml,
      text: bodyText,
      inReplyToMessageId: original.rfc822MessageId,
    });
  }

  async close(): Promise<void> {
    if (this.client) {
      try {
        await this.client.logout();
      } catch {
        // already closed
      }
      this.client = null;
    }
    this.transporter.close();
  }
}
