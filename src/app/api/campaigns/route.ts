import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

export async function GET() {
  const campaigns = await prisma.campaign.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      _count: { select: { campaignLeads: true } },
      mailboxes: { include: { mailbox: { select: { email: true } } } },
    },
  });
  return NextResponse.json({ campaigns });
}

const createSchema = z.object({ name: z.string().min(1) });

export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const campaign = await prisma.campaign.create({ data: { name: parsed.data.name } });
  return NextResponse.json({ campaign }, { status: 201 });
}
