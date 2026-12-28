import { prisma } from "@/server/db";
import { UniboxClient } from "./UniboxClient";

export const dynamic = "force-dynamic";

export default async function UniboxPage() {
  const threads = await prisma.thread.findMany({
    orderBy: { lastMessageAt: "desc" },
    include: {
      mailbox: { select: { email: true } },
      messages: {
        orderBy: { sentAt: "asc" },
        include: { campaignLead: { include: { campaign: { select: { name: true } } } } },
      },
    },
    take: 100,
  });

  // Best-effort "who is this" enrichment for the thread list/header — only
  // threads whose counterpart is a known Lead get a real name/company;
  // everyone else falls back to their raw email address.
  const participantEmails = [...new Set(threads.map((t) => t.participantEmail))];
  const leads = await prisma.lead.findMany({
    where: { email: { in: participantEmails } },
    select: { email: true, firstName: true, lastName: true, company: true },
  });
  const leadsByEmail = Object.fromEntries(leads.map((l) => [l.email, l]));

  return (
    <div className="h-screen">
      <UniboxClient threads={threads} leadsByEmail={leadsByEmail} />
    </div>
  );
}
