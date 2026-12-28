import type { MailboxAccount, SeedInbox } from "@prisma/client";
import { decryptSecret } from "../crypto";
import type { MailboxConnector } from "./types";
import { SmtpImapConnector } from "./smtpImap";
import { GoogleMailboxConnector } from "./google";
import { MicrosoftMailboxConnector } from "./microsoft";

export * from "./types";

/** Build the right connector for a mailbox row, decrypting its secret just-in-time. */
export function getMailboxConnector(mailbox: MailboxAccount): MailboxConnector {
  switch (mailbox.provider) {
    case "SMTP_IMAP": {
      if (
        !mailbox.smtpHost ||
        !mailbox.smtpPort ||
        !mailbox.imapHost ||
        !mailbox.imapPort ||
        !mailbox.encryptedPassword
      ) {
        throw new Error(`Mailbox ${mailbox.email} is missing SMTP/IMAP connection details`);
      }
      return new SmtpImapConnector({
        email: mailbox.email,
        fromName: mailbox.fromName,
        password: decryptSecret(mailbox.encryptedPassword),
        smtpHost: mailbox.smtpHost,
        smtpPort: mailbox.smtpPort,
        smtpSecure: mailbox.smtpSecure ?? true,
        imapHost: mailbox.imapHost,
        imapPort: mailbox.imapPort,
      });
    }
    case "GOOGLE": {
      if (!mailbox.oauthRefreshTokenEnc) {
        throw new Error(`Mailbox ${mailbox.email} has no Google OAuth refresh token`);
      }
      return new GoogleMailboxConnector({
        email: mailbox.email,
        refreshToken: decryptSecret(mailbox.oauthRefreshTokenEnc),
      });
    }
    case "MICROSOFT": {
      if (!mailbox.oauthRefreshTokenEnc) {
        throw new Error(`Mailbox ${mailbox.email} has no Microsoft OAuth refresh token`);
      }
      return new MicrosoftMailboxConnector({
        email: mailbox.email,
        refreshToken: decryptSecret(mailbox.oauthRefreshTokenEnc),
      });
    }
    default:
      throw new Error(`Unknown mailbox provider: ${mailbox.provider}`);
  }
}

/** Same idea as getMailboxConnector, for a SeedInbox row (deliverability test
 * targets) instead of a full MailboxAccount — a deliberately smaller record
 * since seeds only ever need to be read from, never scheduled/ramped/capped. */
export function getSeedConnector(seed: SeedInbox): MailboxConnector {
  switch (seed.provider) {
    case "SMTP_IMAP": {
      if (!seed.smtpHost || !seed.imapHost || !seed.encryptedPassword) {
        throw new Error(`Seed inbox ${seed.email} is missing SMTP/IMAP connection details`);
      }
      return new SmtpImapConnector({
        email: seed.email,
        password: decryptSecret(seed.encryptedPassword),
        smtpHost: seed.smtpHost,
        smtpPort: 587,
        smtpSecure: true,
        imapHost: seed.imapHost,
        imapPort: 993,
      });
    }
    case "GOOGLE": {
      if (!seed.oauthRefreshTokenEnc) throw new Error(`Seed inbox ${seed.email} has no Google refresh token`);
      return new GoogleMailboxConnector({ email: seed.email, refreshToken: decryptSecret(seed.oauthRefreshTokenEnc) });
    }
    case "MICROSOFT": {
      if (!seed.oauthRefreshTokenEnc) throw new Error(`Seed inbox ${seed.email} has no Microsoft refresh token`);
      return new MicrosoftMailboxConnector({ email: seed.email, refreshToken: decryptSecret(seed.oauthRefreshTokenEnc) });
    }
    default:
      throw new Error(`Unknown seed provider: ${seed.provider}`);
  }
}
