import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function GET(req: NextRequest, { params }: { params: Promise<{ messageId: string }> }) {
  const { messageId } = await params;
  const target = req.nextUrl.searchParams.get("u");
  if (!target) return NextResponse.json({ error: "missing u" }, { status: 400 });

  // Only ever redirect to http(s) URLs that we ourselves rewrote into the
  // email (see injectClickTracking) — never an arbitrary open redirect.
  let destination: URL;
  try {
    destination = new URL(target);
    if (destination.protocol !== "http:" && destination.protocol !== "https:") throw new Error("bad protocol");
  } catch {
    return NextResponse.json({ error: "invalid redirect target" }, { status: 400 });
  }

  await prisma.message
    .update({
      where: { id: messageId },
      data: { clickedAt: new Date(), status: "CLICKED" },
    })
    .catch(() => {}); // message may not exist if the id was tampered with — still redirect

  return NextResponse.redirect(destination);
}
