import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { TRANSPARENT_GIF } from "@/server/sending/tracking";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ pixelId: string }> }) {
  const { pixelId } = await params;
  // Fire-and-forget style: never let a tracking read fail the pixel response.
  prisma.message
    .findUnique({ where: { trackingPixelId: pixelId } })
    .then((message) => {
      if (!message || message.openedAt) return;
      return prisma.message.update({
        where: { id: message.id },
        data: { openedAt: new Date(), status: message.status === "SENT" ? "OPENED" : message.status },
      });
    })
    .catch(() => {});

  return new NextResponse(TRANSPARENT_GIF, {
    headers: {
      "Content-Type": "image/gif",
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
