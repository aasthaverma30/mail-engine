import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json();

  const data: { warmupEnabled?: boolean; sendingEnabled?: boolean } = {};
  if (typeof body.warmupEnabled === "boolean") data.warmupEnabled = body.warmupEnabled;
  if (typeof body.sendingEnabled === "boolean") data.sendingEnabled = body.sendingEnabled;

  const mailbox = await prisma.mailboxAccount.update({ where: { id }, data });
  return NextResponse.json({ mailbox });
}
