import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

export async function GET() {
  const pools = await prisma.warmupPool.findMany({
    include: { members: { include: { mailbox: { select: { id: true, email: true, healthScore: true } } } } },
  });
  return NextResponse.json({ pools });
}

const createSchema = z.object({
  name: z.string().min(1),
  dailyVolumePerMailbox: z.number().int().positive().default(5),
  replyProbability: z.number().min(0).max(1).default(0.35),
});

export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const pool = await prisma.warmupPool.create({ data: parsed.data });
  return NextResponse.json({ pool }, { status: 201 });
}
