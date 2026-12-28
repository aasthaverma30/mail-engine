import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { Prisma } from "@prisma/client";
import { z } from "zod";

const variantSchema = z.object({
  label: z.string().min(1).max(4),
  subject: z.string().optional(),
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional(),
  attachmentsJson: z.array(z.record(z.string(), z.unknown())).optional(),
});

const createSchema = z.object({
  name: z.string().min(1),
  variants: z.array(variantSchema).min(1),
});

/** List every reply template with its variants, each variant's real send/open
 * counts computed live from Message rows (no separate counters to drift). */
export async function GET() {
  const templates = await prisma.replyTemplate.findMany({
    orderBy: { createdAt: "desc" },
    include: { variants: { orderBy: { label: "asc" } } },
  });

  const withStats = await Promise.all(
    templates.map(async (t) => ({
      ...t,
      variants: await Promise.all(
        t.variants.map(async (v) => {
          const [sent, opened] = await Promise.all([
            prisma.message.count({ where: { replyVariantId: v.id, sentAt: { not: null } } }),
            prisma.message.count({ where: { replyVariantId: v.id, openedAt: { not: null } } }),
          ]);
          return { ...v, sent, opened, openRate: sent > 0 ? Math.round((opened / sent) * 100) : null };
        })
      ),
    }))
  );

  return NextResponse.json({ templates: withStats });
}

export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const template = await prisma.replyTemplate.create({
    data: {
      name: parsed.data.name,
      variants: {
        create: parsed.data.variants.map((v) => ({
          ...v,
          attachmentsJson: v.attachmentsJson as Prisma.InputJsonValue | undefined,
        })),
      },
    },
    include: { variants: true },
  });

  return NextResponse.json({ template });
}
