import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/server/db";
import { getMailboxConnector } from "@/server/mailbox";
import { uploadLocalPath } from "@/server/uploads";
import { newTrackingPixelId, injectOpenPixel, injectClickTracking } from "@/server/sending/tracking";
import { pickLeastUsedVariant } from "@/server/replyTemplates";
import { z } from "zod";

const attachmentSchema = z.object({
  uploadId: z.string(),
  filename: z.string(),
  mimeType: z.string(),
});

const replySchema = z.object({
  bodyHtml: z.string().min(1),
  bodyText: z.string().optional(),
  attachments: z.array(attachmentSchema).optional(),
  // Either send a specific variant explicitly, or ask the engine to rotate
  // across a template's variants for real A/B exposure balance.
  replyVariantId: z.string().optional(),
  autoPickFromTemplateId: z.string().optional(),
});

/** Send a human reply from the Unibox — the agent/operator replying to a
 * lead who wrote back, same mailbox the thread came in on. Supports optional
 * attachments and an A/B reply-template variant (open/click tracking is
 * injected the same way campaign sends are, so variant win-rate is real). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: threadId } = await params;
  const parsed = replySchema.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    include: { mailbox: true, messages: { orderBy: { sentAt: "desc" }, take: 1 } },
  });
  if (!thread) return NextResponse.json({ error: "thread not found" }, { status: 404 });
  const lastInbound = thread.messages.find((m) => m.direction === "INBOUND") ?? thread.messages[0];
  if (!lastInbound) return NextResponse.json({ error: "no message to reply to" }, { status: 400 });

  let replyVariantId = parsed.data.replyVariantId ?? null;
  if (!replyVariantId && parsed.data.autoPickFromTemplateId) {
    const picked = await pickLeastUsedVariant(parsed.data.autoPickFromTemplateId);
    replyVariantId = picked?.id ?? null;
  }

  // Resolve each attachment's Upload row -> a real local-disk path, verifying
  // it actually exists rather than trusting whatever the client claims.
  const uploads = parsed.data.attachments?.length
    ? await prisma.upload.findMany({ where: { id: { in: parsed.data.attachments.map((a) => a.uploadId) } } })
    : [];
  const attachments = (parsed.data.attachments ?? [])
    .map((a) => {
      const upload = uploads.find((u) => u.id === a.uploadId);
      if (!upload) return null;
      return { filename: upload.filename, localPath: uploadLocalPath(upload.storedPath), contentType: upload.mimeType };
    })
    .filter((a): a is NonNullable<typeof a> => a !== null);

  const subject = thread.subject.startsWith("Re:") ? thread.subject : `Re: ${thread.subject}`;
  const trackingPixelId = newTrackingPixelId();

  const connector = getMailboxConnector(thread.mailbox);
  try {
    // Create first (QUEUED) to get a real message id for click-tracking links.
    const message = await prisma.message.create({
      data: {
        threadId,
        mailboxId: thread.mailboxId,
        replyVariantId,
        direction: "OUTBOUND",
        status: "QUEUED",
        fromEmail: thread.mailbox.email,
        toEmail: thread.participantEmail,
        subject,
        bodyHtml: parsed.data.bodyHtml,
        bodyText: parsed.data.bodyText,
        attachmentsJson: attachments.length
          ? attachments.map((a) => ({ filename: a.filename, mimeType: a.contentType }))
          : undefined,
        trackingPixelId,
      },
    });

    const trackedHtml = injectOpenPixel(injectClickTracking(parsed.data.bodyHtml, message.id), trackingPixelId);

    const result = await connector.send({
      to: thread.participantEmail,
      subject,
      html: trackedHtml,
      text: parsed.data.bodyText,
      inReplyToMessageId: lastInbound.rfc822MessageId ?? undefined,
      attachments: attachments.length ? attachments : undefined,
    });

    const sent = await prisma.message.update({
      where: { id: message.id },
      data: {
        rfc822MessageId: result.rfc822MessageId,
        inReplyTo: lastInbound.rfc822MessageId,
        status: "SENT",
        sentAt: new Date(),
      },
    });
    await prisma.thread.update({ where: { id: threadId }, data: { lastMessageAt: new Date() } });

    return NextResponse.json({ message: sent });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "send failed" }, { status: 500 });
  } finally {
    await connector.close();
  }
}
