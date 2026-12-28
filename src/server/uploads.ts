import { randomUUID } from "crypto";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "./db";

// Local disk storage, outside `public/` so files are never statically served
// directly — every read goes through /api/uploads/[id] which checks the DB
// row first.
const UPLOADS_DIR = path.join(process.cwd(), "uploads");

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "file";
}

export async function saveUpload(opts: {
  originalFilename: string;
  mimeType: string;
  buffer: Buffer;
  kind?: "file" | "video";
}): Promise<{ id: string; filename: string; url: string; mimeType: string; sizeBytes: number }> {
  await mkdir(UPLOADS_DIR, { recursive: true });
  const storedName = `${randomUUID()}__${sanitizeFilename(opts.originalFilename)}`;
  await writeFile(path.join(UPLOADS_DIR, storedName), opts.buffer);

  const upload = await prisma.upload.create({
    data: {
      filename: opts.originalFilename,
      storedPath: storedName,
      mimeType: opts.mimeType,
      sizeBytes: opts.buffer.byteLength,
      kind: opts.kind ?? "file",
    },
  });

  return {
    id: upload.id,
    filename: upload.filename,
    url: `/api/uploads/${upload.id}`,
    mimeType: upload.mimeType,
    sizeBytes: upload.sizeBytes,
  };
}

/** Absolute path on disk for an Upload row — used when attaching a file to an
 * outgoing email (nodemailer/Graph both read from local disk). */
export function uploadLocalPath(storedPath: string): string {
  return path.join(UPLOADS_DIR, storedPath);
}
