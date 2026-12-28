import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";

/** One-click unsubscribe, linked from every campaign email's footer (see
 * injectUnsubscribeFooter). Idempotent and safe to hit via GET since it's a
 * simple mailto-style unsubscribe link, not a destructive admin action. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ campaignLeadId: string }> }) {
  const { campaignLeadId } = await params;
  await prisma.campaignLead
    .update({
      where: { id: campaignLeadId },
      data: { status: "UNSUBSCRIBED", nextSendAt: null },
    })
    .catch(() => {});

  return new NextResponse(
    `<html><body style="font-family:sans-serif;padding:40px;text-align:center;">
      <h2>You've been unsubscribed</h2>
      <p>You will not receive further emails from this sequence.</p>
    </body></html>`,
    { headers: { "Content-Type": "text/html" } }
  );
}
