import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

const assignSchema = z.object({ mailboxIds: z.array(z.string().min(1)).min(1) });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: campaignId } = await params;
  const parsed = assignSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  await prisma.$transaction(
    parsed.data.mailboxIds.map((mailboxId) =>
      prisma.campaignMailbox.upsert({
        where: { campaignId_mailboxId: { campaignId, mailboxId } },
        create: { campaignId, mailboxId },
        update: {},
      })
    )
  );

  // Assigning a mailbox to a real campaign is the explicit switch that turns
  // on its sendingEnabled flag — being in a warmup pool alone never does.
  await prisma.mailboxAccount.updateMany({
    where: { id: { in: parsed.data.mailboxIds } },
    data: { sendingEnabled: true },
  });

  return NextResponse.json({ ok: true });
}
