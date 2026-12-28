import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const schema = z.object({
  label: z.string().min(1).max(4),
  subject: z.string().optional(),
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional(),
  attachmentsJson: z.array(z.record(z.string(), z.unknown())).optional(),
});

/** Add a new A/B variant (e.g. "B") to an existing reply template. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: templateId } = await params;
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const template = await prisma.replyTemplate.findUnique({ where: { id: templateId } });
  if (!template) return NextResponse.json({ error: "template not found" }, { status: 404 });

  const variant = await prisma.replyTemplateVariant.create({
    data: {
      templateId,
      ...parsed.data,
      attachmentsJson: parsed.data.attachmentsJson as Prisma.InputJsonValue | undefined,
    },
  });

  return NextResponse.json({ variant });
}
