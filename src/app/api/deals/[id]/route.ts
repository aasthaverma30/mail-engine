import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

const updateSchema = z.object({
  stage: z.enum(["INTERESTED", "MEETING_BOOKED", "MEETING_COMPLETED", "WON", "LOST"]).optional(),
  valueCents: z.number().int().min(0).optional(),
});

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const parsed = updateSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const deal = await prisma.deal.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ deal });
}
