import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import { prisma } from "@/server/db";
import { uploadLocalPath } from "@/server/uploads";

/** Streams a locally-stored upload back by its DB id — never serves straight
 * off disk by filename, so a guessed path can't read an arbitrary file. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const upload = await prisma.upload.findUnique({ where: { id } });
  if (!upload) return NextResponse.json({ error: "not found" }, { status: 404 });

  const buffer = await readFile(uploadLocalPath(upload.storedPath));
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": upload.mimeType,
      "Content-Disposition": `inline; filename="${encodeURIComponent(upload.filename)}"`,
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
