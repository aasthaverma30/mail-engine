import { NextRequest, NextResponse } from "next/server";
import { buildVideoEmbedHtml } from "@/server/email/videoEmbed";
import { z } from "zod";

const schema = z.object({ url: z.string().url() });

export async function POST(req: NextRequest) {
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  return NextResponse.json({ html: buildVideoEmbedHtml(parsed.data.url) });
}
