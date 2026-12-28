import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

const variantSchema = z.object({
  label: z.string().default("A"),
  weight: z.number().int().positive().default(100),
  subject: z.string().min(1),
  bodyHtml: z.string().min(1),
});

const createStepSchema = z.object({
  waitDays: z.number().int().min(0).default(3),
  condition: z.enum(["ALWAYS", "NO_REPLY_YET", "NO_OPEN_YET"]).default("NO_REPLY_YET"),
  variants: z.array(variantSchema).min(1),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: campaignId } = await params;
  const parsed = createStepSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const existingCount = await prisma.sequenceStep.count({ where: { campaignId } });
  const step = await prisma.sequenceStep.create({
    data: {
      campaignId,
      order: existingCount,
      waitDays: existingCount === 0 ? 0 : parsed.data.waitDays, // first step always sends immediately
      condition: parsed.data.condition,
      variants: { create: parsed.data.variants },
    },
    include: { variants: true },
  });

  return NextResponse.json({ step }, { status: 201 });
}
