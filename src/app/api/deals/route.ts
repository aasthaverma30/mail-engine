import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

export async function GET() {
  const deals = await prisma.deal.findMany({
    include: { lead: true },
    orderBy: { updatedAt: "desc" },
  });
  const byStage = {
    INTERESTED: deals.filter((d) => d.stage === "INTERESTED"),
    MEETING_BOOKED: deals.filter((d) => d.stage === "MEETING_BOOKED"),
    MEETING_COMPLETED: deals.filter((d) => d.stage === "MEETING_COMPLETED"),
    WON: deals.filter((d) => d.stage === "WON"),
    LOST: deals.filter((d) => d.stage === "LOST"),
  };
  return NextResponse.json({ byStage });
}

const createSchema = z.object({
  leadId: z.string().min(1),
  stage: z.enum(["INTERESTED", "MEETING_BOOKED", "MEETING_COMPLETED", "WON", "LOST"]).default("INTERESTED"),
  valueCents: z.number().int().min(0).optional(),
});

export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const deal = await prisma.deal.create({ data: parsed.data });
  return NextResponse.json({ deal }, { status: 201 });
}
