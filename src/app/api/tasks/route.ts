import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { z } from "zod";

export async function GET() {
  const tasks = await prisma.task.findMany({ orderBy: [{ done: "asc" }, { dueAt: "asc" }] });
  return NextResponse.json({ tasks });
}

const createSchema = z.object({ title: z.string().min(1), dueAt: z.string().datetime().optional() });

export async function POST(req: NextRequest) {
  const parsed = createSchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  const task = await prisma.task.create({
    data: { title: parsed.data.title, dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : undefined },
  });
  return NextResponse.json({ task }, { status: 201 });
}
