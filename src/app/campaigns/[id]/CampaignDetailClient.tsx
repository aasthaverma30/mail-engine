"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type {
  Campaign,
  CampaignLead,
  CampaignMailbox,
  Lead,
  MailboxAccount,
  SequenceStep,
  SequenceVariant,
} from "@prisma/client";
import { RichTextEditor } from "./RichTextEditor";

type FullCampaign = Campaign & {
  steps: (SequenceStep & { variants: SequenceVariant[] })[];
  mailboxes: (CampaignMailbox & { mailbox: MailboxAccount })[];
  campaignLeads: (CampaignLead & { lead: Lead })[];
};

type Stats = {
  byStatus: Record<string, number>;
  totalSent: number;
  opened: number;
  clicked: number;
  perStep: { order: number; waitDays: number; sent: number; opened: number }[];
};

const TABS = ["Leads", "Editor", "Analytics", "Mailboxes"] as const;

export function CampaignDetailClient({
  campaign,
  mailboxes,
  stats,
}: {
  campaign: FullCampaign;
  mailboxes: MailboxAccount[];
  stats: Stats;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Leads");
  const [csvText, setCsvText] = useState("");
  const [importResult, setImportResult] = useState<string | null>(null);
  const [subject, setSubject] = useState("");
  const [bodyHtml, setBodyHtml] = useState("");
  const [waitDays, setWaitDays] = useState(3);
  const [stepError, setStepError] = useState<string | null>(null);
  const [selectedMailboxes, setSelectedMailboxes] = useState<string[]>(
    campaign.mailboxes.map((m) => m.mailboxId)
  );

  // Extra CSV columns (e.g. "email1", "subjectA") imported as personalization
  // tokens, collected across every lead in this campaign so the variable
  // picker offers them alongside the standard fields.
  const customFieldKeys = Array.from(
    new Set(
      campaign.campaignLeads.flatMap((cl) =>
        Object.keys((cl.lead.customFields as Record<string, unknown> | null) ?? {})
      )
    )
  );

  async function setStatus(status: string) {
    await fetch(`/api/campaigns/${campaign.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    router.refresh();
  }

  async function importCsvText(text: string) {
    const res = await fetch(`/api/campaigns/${campaign.id}/leads`, {
      method: "POST",
      headers: { "Content-Type": "text/csv" },
      body: text,
    });
    const body = await res.json();
    setImportResult(res.ok ? `Imported ${body.imported}, skipped ${body.skipped}` : body.error);
    router.refresh();
  }

  async function importCsv() {
    await importCsvText(csvText);
  }

  async function importCsvFile(file: File) {
    const text = await file.text();
    await importCsvText(text);
  }

  async function addStep() {
    setStepError(null);
    const res = await fetch(`/api/campaigns/${campaign.id}/steps`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        waitDays,
        condition: "NO_REPLY_YET",
        variants: [{ label: "A", subject, bodyHtml }],
      }),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setStepError(body?.error ? JSON.stringify(body.error) : `Save failed (${res.status})`);
      return;
    }
    setSubject("");
    setBodyHtml("");
    router.refresh();
  }

  async function saveMailboxes() {
    await fetch(`/api/campaigns/${campaign.id}/mailboxes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mailboxIds: selectedMailboxes }),
    });
    router.refresh();
  }

  return (
    <div className="p-8 max-w-4xl">
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">{campaign.name}</h1>
        <div className="flex gap-2">
          <span className="rounded bg-zinc-800 px-2 py-1 text-xs">{campaign.status}</span>
          {campaign.status === "ACTIVE" ? (
            <button onClick={() => setStatus("PAUSED")} className="rounded bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700">
              Pause
            </button>
          ) : (
            <button onClick={() => setStatus("ACTIVE")} className="rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500">
              Activate
            </button>
          )}
        </div>
      </div>

      <div className="mb-6 flex gap-4 border-b border-zinc-800 text-sm">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 px-1 pb-2 ${
              tab === t ? "border-indigo-500 text-white" : "border-transparent text-zinc-500 hover:text-zinc-300"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "Leads" && (
        <div>
          <p className="mb-2 text-sm text-zinc-400">
            Upload a CSV (e.g. exported from Apollo) with headers: email,firstName,lastName,company,title,website,linkedin,phone
            (extra columns become personalization tokens) — or paste CSV text below.
          </p>
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importCsvFile(file);
              e.target.value = "";
            }}
            className="mb-4 block text-sm text-zinc-400 file:mr-3 file:rounded file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-sm file:text-white hover:file:bg-indigo-500"
          />
          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"email,firstName,company\njane@acme.com,Jane,Acme Inc"}
            className="w-full rounded border border-zinc-700 bg-zinc-800 p-2 font-mono text-xs"
            rows={6}
          />
          <button onClick={importCsv} className="mt-2 rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500">
            Import
          </button>
          {importResult && <p className="mt-2 text-xs text-zinc-400">{importResult}</p>}

          <table className="mt-6 w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-left text-zinc-500">
                <th className="py-2">Email</th>
                <th>Company</th>
                <th>Status</th>
                <th>Step</th>
              </tr>
            </thead>
            <tbody>
              {campaign.campaignLeads.map((cl) => (
                <tr key={cl.id} className="border-b border-zinc-900">
                  <td className="py-2">{cl.lead.email}</td>
                  <td>{cl.lead.company}</td>
                  <td>{cl.status}</td>
                  <td>{cl.currentStepOrder}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "Editor" && (
        <div>
          <div className="space-y-3">
            {campaign.steps.map((step) => (
              <div key={step.id} className="rounded border border-zinc-800 bg-zinc-900 p-3 text-sm">
                <div className="mb-1 text-xs text-zinc-500">
                  Step {step.order + 1} · wait {step.waitDays}d · {step.condition}
                </div>
                {step.variants.map((v) => (
                  <div key={v.id} className="mb-2">
                    <div className="font-medium">{v.subject}</div>
                    <div className="text-xs text-zinc-400" dangerouslySetInnerHTML={{ __html: v.bodyHtml }} />
                  </div>
                ))}
              </div>
            ))}
          </div>

          <div className="mt-6 rounded border border-zinc-800 bg-zinc-900 p-4">
            <h3 className="mb-2 text-sm font-medium">Add step</h3>
            <input
              placeholder="Subject (supports {{firstName}}, {{company}}, ...)"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="mb-2 w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm"
            />
            <div className="mb-2">
              <RichTextEditor value={bodyHtml} onChange={setBodyHtml} extraTokens={customFieldKeys} />
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-zinc-400">Wait days before this step:</label>
              <input
                type="number"
                value={waitDays}
                onChange={(e) => setWaitDays(Number(e.target.value))}
                className="w-16 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-sm"
              />
            </div>
            <button onClick={addStep} className="mt-3 rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500">
              + Add step
            </button>
            {stepError && <p className="mt-2 text-xs text-red-400">{stepError}</p>}
          </div>
        </div>
      )}

      {tab === "Analytics" && (
        <div>
          <div className="grid grid-cols-4 gap-3 text-sm">
            <Stat label="Sent" value={stats.totalSent} />
            <Stat label="Opened" value={stats.opened} />
            <Stat label="Clicked" value={stats.clicked} />
            <Stat label="Replied" value={stats.byStatus.REPLIED ?? 0} />
            <Stat label="Pending" value={stats.byStatus.PENDING ?? 0} />
            <Stat label="In progress" value={stats.byStatus.IN_PROGRESS ?? 0} />
            <Stat label="Completed" value={stats.byStatus.COMPLETED ?? 0} />
            <Stat label="Unsubscribed" value={stats.byStatus.UNSUBSCRIBED ?? 0} />
          </div>

          <h3 className="mt-6 mb-2 text-sm font-medium">Sent per step</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-zinc-800 text-left text-zinc-500">
                <th className="py-2">Step</th>
                <th>Wait</th>
                <th>Sent</th>
                <th>Opened</th>
                <th>Open rate</th>
              </tr>
            </thead>
            <tbody>
              {stats.perStep.map((s) => (
                <tr key={s.order} className="border-b border-zinc-900">
                  <td className="py-2">Step {s.order + 1}</td>
                  <td>{s.waitDays}d</td>
                  <td>{s.sent}</td>
                  <td>{s.opened}</td>
                  <td>{s.sent > 0 ? `${Math.round((s.opened / s.sent) * 100)}%` : "—"}</td>
                </tr>
              ))}
              {stats.perStep.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-3 text-zinc-500">
                    No steps yet — add one in the Editor tab.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "Mailboxes" && (
        <div>
          <p className="mb-2 text-sm text-zinc-400">
            Select which mailboxes this campaign is allowed to rotate sends through.
          </p>
          <div className="h-48 w-80 overflow-y-auto rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-sm">
            {mailboxes.map((m) => {
              const checked = selectedMailboxes.includes(m.id);
              return (
                <label key={m.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-zinc-700">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) =>
                      setSelectedMailboxes((prev) =>
                        e.target.checked ? [...prev, m.id] : prev.filter((id) => id !== m.id)
                      )
                    }
                  />
                  <span>
                    {m.email} ({m.healthScore}%)
                  </span>
                </label>
              );
            })}
          </div>
          <div>
            <button onClick={saveMailboxes} className="mt-2 rounded bg-indigo-600 px-3 py-1.5 text-sm hover:bg-indigo-500">
              Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 p-3">
      <div className="text-xs text-zinc-500">{label}</div>
      <div className="text-lg font-semibold">{value}</div>
    </div>
  );
}
