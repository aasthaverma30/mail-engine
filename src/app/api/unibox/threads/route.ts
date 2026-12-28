import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";

/** Unibox list, mirroring Instantly's folders: replies, unknown_senders,
 * sent, scheduled. ?folder= filters; omit for everything. */
export async function GET(req: NextRequest) {
  const folder = req.nextUrl.searchParams.get("folder");
  const threads = await prisma.thread.findMany({
    where: folder ? { folder } : undefined,
    orderBy: { lastMessageAt: "desc" },
    include: {
      mailbox: { select: { email: true } },
      messages: { orderBy: { sentAt: "desc" }, take: 1 },
    },
    take: 100,
  });
  return NextResponse.json({ threads });
}
