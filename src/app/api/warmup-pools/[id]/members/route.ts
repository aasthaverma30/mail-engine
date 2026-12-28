import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

const addSchema = z.object({ mailboxIds: z.array(z.string().min(1)).min(1) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: poolId } = await params;
  const parsed = addSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  await prisma.$transaction(
    parsed.data.mailboxIds.map((mailboxId) =>
      prisma.warmupPoolMember.upsert({
        where: { poolId_mailboxId: { poolId, mailboxId } },
        create: { poolId, mailboxId },
        update: {},
      })
    )
  );
  await prisma.mailboxAccount.updateMany({
    where: { id: { in: parsed.data.mailboxIds } },
    data: { warmupEnabled: true },
  });

  return NextResponse.json({ ok: true });
}
