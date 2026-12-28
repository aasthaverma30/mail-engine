import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { encryptSecret } from "@/server/crypto";
import { z } from "zod";

export async function GET() {
  const mailboxes = await prisma.mailboxAccount.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      email: true,
      provider: true,
      status: true,
      healthScore: true,
      dailyCap: true,
      warmupEnabled: true,
      sendingEnabled: true,
      createdAt: true,
    },
  });
  return NextResponse.json({ mailboxes });
}

const createSmtpImapSchema = z.object({
  provider: z.literal("SMTP_IMAP"),
  email: z.string().email(),
  fromName: z.string().min(1).optional(),
  password: z.string().min(1),
  smtpHost: z.string().min(1),
  smtpPort: z.number().int().positive(),
  imapHost: z.string().min(1),
  imapPort: z.number().int().positive().default(993),
  dailyCap: z.number().int().positive().default(20),
});

/** Create a generic SMTP/IMAP mailbox (Gmail/Microsoft use the OAuth connect
 * routes instead — see /api/mailboxes/google and /api/mailboxes/microsoft). */
export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = createSmtpImapSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }
  const data = parsed.data;

  const mailbox = await prisma.mailboxAccount.create({
    data: {
      provider: "SMTP_IMAP",
      email: data.email,
      // Falls back to a capitalized local-part — a bare address with no
      // display name reads as bot/spam traffic to receiving mail servers.
      fromName: data.fromName ?? data.email.split("@")[0].replace(/[._]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      encryptedPassword: encryptSecret(data.password),
      smtpHost: data.smtpHost,
      smtpPort: data.smtpPort,
      // Port 465 is implicit TLS (secure: true); every other port (587, 25,
      // etc.) uses STARTTLS, which nodemailer negotiates itself when
      // secure: false — hardcoding true broke Gmail/Outlook's port 587.
      smtpSecure: data.smtpPort === 465,
      imapHost: data.imapHost,
      imapPort: data.imapPort,
      dailyCap: data.dailyCap,
      status: "CONNECTING",
    },
  });

  return NextResponse.json({ mailbox }, { status: 201 });
}
