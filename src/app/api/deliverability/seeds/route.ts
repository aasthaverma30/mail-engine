import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { encryptSecret } from "@/server/crypto";
import { z } from "zod";

export async function GET() {
  const seeds = await prisma.seedInbox.findMany({
    select: { id: true, email: true, provider: true, label: true, active: true },
  });
  return NextResponse.json({ seeds });
}

const createSchema = z.object({
  email: z.string().email(),
  provider: z.literal("SMTP_IMAP"),
  label: z.string().optional(),
  password: z.string().min(1),
  smtpHost: z.string().min(1),
  imapHost: z.string().min(1),
});

/** Seed inboxes are the panel a deliverability test probes against — one per
 * provider you care about (a plain Gmail account, an Outlook.com account,
 * etc), set up with an app password. These are separate from your real
 * sending mailboxes and from the warmup pool. */
export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const data = parsed.data;
  const seed = await prisma.seedInbox.create({
    data: {
      email: data.email,
      provider: data.provider,
      label: data.label,
      smtpHost: data.smtpHost,
      imapHost: data.imapHost,
      encryptedPassword: encryptSecret(data.password),
    },
  });
  return NextResponse.json({ seed }, { status: 201 });
}
