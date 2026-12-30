import { prisma } from "../db";
import { getMailboxConnector } from "../mailbox";
import { pickMailboxForCampaign, recordSend } from "./capacity";
import { personalize, pickVariant } from "./personalize";
import {
  injectOpenPixel,
  injectClickTracking,
  injectUnsubscribeFooter,
  newTrackingPixelId,
} from "./tracking";
import { addDays } from "date-fns";

/**
 * Advance one CampaignLead by exactly one sequence step: pick a sending
 * mailbox, pick/stick an A/B variant, personalize + inject tracking, send,
 * log the Message row, and schedule nextSendAt for the following step.
 *
 * Called by the worker's campaign-send queue, one job per due CampaignLead.
 * Idempotent-ish: if no mailbox has capacity right now, it reschedules a
 * short retry instead of throwing, so a temporary cap shortage just delays
 * rather than drops the send.
 */
export async function sendCampaignStep(campaignLeadId: string): Promise<void> {
  const campaignLead = await prisma.campaignLead.findUnique({
    where: { id: campaignLeadId },
    include: { lead: true, campaign: true },
  });

  if (!campaignLead) return; // campaign deleted after this job was queued
  if (campaignLead.status !== "PENDING" && campaignLead.status !== "IN_PROGRESS") return;

  // The job may have been queued a while ago: re-check that the campaign is
  // still running (pausing must stop already-queued sends) and that this lead
  // is still due (a duplicate job must not send the next step early).
  if (campaignLead.campaign.status !== "ACTIVE") return;
  if (!campaignLead.nextSendAt || campaignLead.nextSendAt > new Date()) return;

  const step = await prisma.sequenceStep.findFirst({
    where: { campaignId: campaignLead.campaignId, order: campaignLead.currentStepOrder },
    include: { variants: true },
  });

  if (!step) {
    // A campaign with no steps at all is unfinished, not completed.
    const stepCount = await prisma.sequenceStep.count({ where: { campaignId: campaignLead.campaignId } });
    if (stepCount === 0) return;
    await prisma.campaignLead.update({
      where: { id: campaignLeadId },
      data: { status: "COMPLETED", nextSendAt: null },
    });
    return;
  }

  // NO_REPLY_YET is already enforced structurally: pollMailboxInbox flips a
  // CampaignLead straight to REPLIED and clears nextSendAt the moment a reply
  // comes in (see unibox/poll.ts), and the scheduler only ever enqueues
  // PENDING/IN_PROGRESS leads with a due nextSendAt — so a REPLIED lead can
  // never reach this function in the first place.

  const mailbox = await pickMailboxForCampaign(campaignLead.campaignId);
  if (!mailbox) {
    // No mailbox has room today — try again in an hour.
    await prisma.campaignLead.update({
      where: { id: campaignLeadId },
      data: { nextSendAt: addDays(new Date(), 0) },
    });
    return;
  }

  const stickyAssignment = (campaignLead.variantLabelByStep as Record<string, string> | null) ?? {};
  let variant = step.variants.find((v) => v.label === stickyAssignment[String(step.order)]);
  if (!variant) {
    variant = pickVariant(step.variants);
    stickyAssignment[String(step.order)] = variant.label;
  }

  const trackingPixelId = newTrackingPixelId();
  let html = personalize(variant.bodyHtml, campaignLead.lead);
  const subject = personalize(variant.subject, campaignLead.lead);

  // Outbound sends need a Thread too, or they never show up anywhere in
  // Unibox (poll.ts only creates/updates threads for *inbound* mail). Reuse
  // an existing thread with this counterpart if one exists — e.g. they
  // already replied, or a previous step already opened one — rather than
  // forking a second thread or clobbering a "replies" folder back to "sent".
  const baseSubject = subject.replace(/^(re|fwd):\s*/i, "").trim();
  const existingThread = await prisma.thread.findFirst({
    where: { mailboxId: mailbox.id, participantEmail: campaignLead.lead.email, subject: baseSubject },
  });
  const thread = existingThread
    ? await prisma.thread.update({ where: { id: existingThread.id }, data: { lastMessageAt: new Date() } })
    : await prisma.thread.create({
        data: {
          mailboxId: mailbox.id,
          subject: baseSubject,
          participantEmail: campaignLead.lead.email,
          lastMessageAt: new Date(),
          folder: "sent",
        },
      });

  const message = await prisma.message.create({
    data: {
      threadId: thread.id,
      mailboxId: mailbox.id,
      campaignLeadId: campaignLead.id,
      variantId: variant.id,
      direction: "OUTBOUND",
      status: "QUEUED",
      fromEmail: mailbox.email,
      toEmail: campaignLead.lead.email,
      subject,
      bodyHtml: html,
      trackingPixelId,
    },
  });

  if (campaignLead.campaign.trackClicks) html = injectClickTracking(html, message.id);
  html = injectUnsubscribeFooter(html, campaignLead.id);
  if (campaignLead.campaign.trackOpens) html = injectOpenPixel(html, trackingPixelId);

  const connector = getMailboxConnector(mailbox);
  try {
    const result = await connector.send({ to: campaignLead.lead.email, subject, html });
    await prisma.message.update({
      where: { id: message.id },
      data: { status: "SENT", sentAt: new Date(), rfc822MessageId: result.rfc822MessageId, bodyHtml: html },
    });
    await recordSend(mailbox.id, "campaign");

    const nextStep = await prisma.sequenceStep.findFirst({
      where: { campaignId: campaignLead.campaignId, order: campaignLead.currentStepOrder + 1 },
    });
    await prisma.campaignLead.update({
      where: { id: campaignLeadId },
      data: {
        status: nextStep ? "IN_PROGRESS" : "COMPLETED",
        currentStepOrder: campaignLead.currentStepOrder + 1,
        nextSendAt: nextStep ? addDays(new Date(), nextStep.waitDays) : null,
        variantLabelByStep: stickyAssignment,
      },
    });
  } catch (err) {
    await prisma.message.update({
      where: { id: message.id },
      data: { status: "FAILED", errorMessage: err instanceof Error ? err.message : String(err) },
    });
    await prisma.campaignLead.update({
      where: { id: campaignLeadId },
      data: { nextSendAt: addDays(new Date(), 1) }, // back off a day and retry the same step
    });
  } finally {
    await connector.close();
  }
}
