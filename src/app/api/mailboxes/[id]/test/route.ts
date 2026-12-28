import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getMailboxConnector } from "@/server/mailbox";

/** Verifies SMTP/IMAP (or OAuth) credentials actually work, by sending a
 * connection-only probe (fetchRecent with a since-date in the future, which
 * returns no results but forces auth). Flips status ACTIVE on success. */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const mailbox = await prisma.mailboxAccount.findUnique({ where: { id } });
  if (!mailbox) return NextResponse.json({ error: "not found" }, { status: 404 });

  const connector = getMailboxConnector(mailbox);
  try {
    await connector.fetchRecent(new Date(Date.now() + 24 * 60 * 60 * 1000));
    await prisma.mailboxAccount.update({ where: { id }, data: { status: "ACTIVE" } });
    return NextResponse.json({ ok: true });
  } catch (err) {
    await prisma.mailboxAccount.update({ where: { id }, data: { status: "ERROR" } });
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 400 }
    );
  } finally {
    await connector.close();
  }
}
