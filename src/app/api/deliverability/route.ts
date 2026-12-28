import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { startDeliverabilityTest } from "@/server/deliverability/runTest";
import { deliverabilityTestQueue } from "@/server/queue/queues";
import { z } from "zod";

export async function GET() {
  const tests = await prisma.deliverabilityTest.findMany({
    orderBy: { createdAt: "desc" },
    include: { mailbox: { select: { email: true } } },
    take: 50,
  });
  return NextResponse.json({ tests });
}

const createSchema = z.object({
  mailboxId: z.string().min(1),
  subject: z.string().min(1).default("Quick question"),
  bodyText: z.string().min(1).default("Hey — just checking this lands okay. Let me know if you got it!"),
});

export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  let testId: string;
  try {
    testId = await startDeliverabilityTest(parsed.data.mailboxId, parsed.data.subject, parsed.data.bodyText);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }

  // Give mail providers a few minutes to file the probe into inbox/spam
  // before we go looking for it.
  await deliverabilityTestQueue.add("check", { testId }, { delay: 5 * 60 * 1000 });

  return NextResponse.json({ testId }, { status: 201 });
}
