import { NextRequest, NextResponse } from "next/server";
import { saveUpload } from "@/server/uploads";

const MAX_BYTES = 25 * 1024 * 1024; // 25MB — generous for a doc/image, caps a runaway video upload

/** Receives one multipart file from the Unibox composer (attachment or video
 * file) and stores it locally, returning the Upload row's id/url. */
export async function POST(req: NextRequest) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "no file" }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "file too large" }, { status: 413 });

  const kind = form.get("kind") === "video" ? "video" : "file";
  const buffer = Buffer.from(await file.arrayBuffer());

  const upload = await saveUpload({
    originalFilename: file.name || "upload",
    mimeType: file.type || "application/octet-stream",
    buffer,
    kind,
  });

  return NextResponse.json({ upload });
}
