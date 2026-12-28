import { prisma } from "@/server/db";
import { DeliverabilityClient } from "./DeliverabilityClient";

export const dynamic = "force-dynamic";

export default async function DeliverabilityPage() {
  const [seeds, mailboxes, tests] = await Promise.all([
    prisma.seedInbox.findMany(),
    prisma.mailboxAccount.findMany({ where: { status: "ACTIVE" } }),
    prisma.deliverabilityTest.findMany({
      orderBy: { createdAt: "desc" },
      include: { mailbox: { select: { email: true } } },
      take: 20,
    }),
  ]);

  return (
    <div className="p-8 max-w-5xl">
      <h1 className="mb-1 text-xl font-semibold">Deliverability Tests</h1>
      <p className="mb-6 text-sm text-zinc-400">
        Send a probe from one of your mailboxes to a panel of seed inboxes across providers, then see
        where each copy landed — inbox, spam, or elsewhere.
      </p>
      <DeliverabilityClient seeds={seeds} mailboxes={mailboxes} />

      <h2 className="mb-2 mt-10 text-sm font-medium text-zinc-300">Recent tests</h2>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-zinc-800 text-left text-zinc-500">
            <th className="py-2">Mailbox</th>
            <th>Status</th>
            <th>Inbox</th>
            <th>Spam</th>
            <th>Other</th>
            <th>Started</th>
          </tr>
        </thead>
        <tbody>
          {tests.map((t) => (
            <tr key={t.id} className="border-b border-zinc-900">
              <td className="py-2">{t.mailbox.email}</td>
              <td>{t.status}</td>
              <td>{t.inboxCount}</td>
              <td className={t.spamCount > 0 ? "text-red-400" : ""}>{t.spamCount}</td>
              <td>{t.otherCount}</td>
              <td>{t.createdAt.toLocaleString()}</td>
            </tr>
          ))}
          {tests.length === 0 && (
            <tr>
              <td colSpan={6} className="py-6 text-center text-zinc-500">
                No tests yet.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
