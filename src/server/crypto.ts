import { createCipheriv, createDecipheriv, randomBytes } from "crypto";
import { getEnv } from "./env";

/**
 * AES-256-GCM at-rest encryption for mailbox secrets (SMTP/IMAP app passwords,
 * OAuth refresh tokens). Output format: base64(iv [12] || authTag [16] || ciphertext).
 * Never log or return decrypted values outside the worker/API boundary that needs them.
 */

function getKey(): Buffer {
  const key = Buffer.from(getEnv().MASTER_ENCRYPTION_KEY, "base64");
  if (key.length !== 32) {
    throw new Error("MASTER_ENCRYPTION_KEY must decode to exactly 32 bytes (base64-encoded).");
  }
  return key;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return Buffer.concat([iv, authTag, ciphertext]).toString("base64");
}

export function decryptSecret(encoded: string): string {
  const raw = Buffer.from(encoded, "base64");
  const iv = raw.subarray(0, 12);
  const authTag = raw.subarray(12, 28);
  const ciphertext = raw.subarray(28);
  const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
