/**
 * Every provider (Google, Microsoft, generic SMTP/IMAP) implements this same
 * interface. The sending engine, warmup engine, and inbox poller are all
 * written against MailboxConnector only — they never branch on `provider`.
 */

export interface EmailAttachment {
  filename: string;
  localPath: string; // absolute path on disk, under the project's uploads/ dir
  contentType?: string;
}

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text?: string;
  inReplyToMessageId?: string; // RFC822 Message-ID this is a reply to, for threading
  headers?: Record<string, string>;
  attachments?: EmailAttachment[];
}

export interface SendResult {
  rfc822MessageId: string;
}

export type MailFolderKind = "inbox" | "spam" | "other" | "unknown";

export interface FetchedMessage {
  rfc822MessageId: string;
  inReplyTo?: string;
  from: string;
  to: string;
  subject: string;
  html?: string;
  text?: string;
  date: Date;
  folder: MailFolderKind;
  uid: string; // provider-native id, needed to mark-read / move later
}

export interface MailboxConnector {
  /** Send one email from this mailbox. */
  send(email: OutgoingEmail): Promise<SendResult>;

  /**
   * List messages that arrived since `sinceDate` across the folders we care
   * about (inbox, spam/junk). Used both by the real inbox poller (Unibox) and
   * by the warmup follow-up job (did my warmup email land in spam?).
   */
  fetchRecent(sinceDate: Date): Promise<FetchedMessage[]>;

  /** Find a specific sent message by its Message-ID, to confirm landing folder. */
  findByMessageId(rfc822MessageId: string): Promise<FetchedMessage | null>;

  /** Mark a message as read (simulates a human opening it during warmup). */
  markRead(uid: string): Promise<void>;

  /** Move a message out of the spam/junk folder into the inbox ("rescue").
   * Returns the message's uid in its new location — a provider may assign a
   * new one on move, and callers must use the returned value afterward. */
  moveToInbox(uid: string): Promise<string>;

  /** Reply in-thread to a message (used by warmup's reply-back behavior). */
  reply(original: FetchedMessage, bodyHtml: string, bodyText: string): Promise<SendResult>;

  /** Release any open connections (IMAP sockets, etc). Call after each job. */
  close(): Promise<void>;
}
