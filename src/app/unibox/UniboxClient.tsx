"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Message, Thread } from "@prisma/client";
import { Select } from "@/components/Select";

type MessageWithCampaign = Message & {
  campaignLead?: { campaign: { name: string } | null } | null;
};

type ThreadWithMessages = Thread & { mailbox: { email: string }; messages: MessageWithCampaign[] };

type LeadInfo = { email: string; firstName: string | null; lastName: string | null; company: string | null };

type ReplyVariant = {
  id: string;
  label: string;
  subject: string | null;
  bodyHtml: string;
  bodyText: string | null;
  attachmentsJson: unknown;
  sent: number;
  opened: number;
  openRate: number | null;
};

type ReplyTemplate = {
  id: string;
  name: string;
  variants: ReplyVariant[];
};

type UploadedFile = { uploadId: string; filename: string; mimeType: string; url: string; sizeBytes: number };

const FOLDERS = [
  { key: "replies", label: "Replies" },
  { key: "unknown_senders", label: "Unknown senders" },
  { key: "sent", label: "Sent" },
];

const AVATAR_COLORS = [
  "bg-rose-600", "bg-indigo-600", "bg-emerald-600", "bg-amber-600",
  "bg-sky-600", "bg-fuchsia-600", "bg-orange-600", "bg-teal-600",
];

function hashString(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function avatarColor(key: string): string {
  return AVATAR_COLORS[hashString(key) % AVATAR_COLORS.length];
}

function displayName(email: string, lead?: LeadInfo): string {
  if (lead && (lead.firstName || lead.lastName)) return [lead.firstName, lead.lastName].filter(Boolean).join(" ");
  const local = email.split("@")[0];
  return local.replace(/[._]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] ?? "?").toUpperCase() + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "").toUpperCase() : "");
}

function isImage(mimeType: string) {
  return mimeType.startsWith("image/");
}

export function UniboxClient({
  threads,
  leadsByEmail,
}: {
  threads: ThreadWithMessages[];
  leadsByEmail: Record<string, LeadInfo>;
}) {
  const router = useRouter();
  const [folder, setFolder] = useState("replies");
  const [selectedId, setSelectedId] = useState<string | null>(threads[0]?.id ?? null);
  const [search, setSearch] = useState("");
  const [sending, setSending] = useState(false);
  const [replying, setReplying] = useState(false);

  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);

  const [attachments, setAttachments] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);

  const [templates, setTemplates] = useState<ReplyTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [selectedVariantMode, setSelectedVariantMode] = useState<string>("auto"); // "auto" | a variant id
  const [templatesLoading, setTemplatesLoading] = useState(false);

  const [linkPopup, setLinkPopup] = useState<{ mode: "link" | "video"; url: string; text: string } | null>(null);
  const savedSelectionRef = useRef<Range | null>(null);

  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [saveMode, setSaveMode] = useState<"new" | "variant">("new");
  const [saveName, setSaveName] = useState("");
  const [saveLabel, setSaveLabel] = useState("B");
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const byFolder = threads.filter((t) => t.folder === folder);
    if (!search.trim()) return byFolder;
    const q = search.trim().toLowerCase();
    return byFolder.filter(
      (t) =>
        t.subject.toLowerCase().includes(q) ||
        t.participantEmail.toLowerCase().includes(q) ||
        displayName(t.participantEmail, leadsByEmail[t.participantEmail]).toLowerCase().includes(q)
    );
  }, [threads, folder, search, leadsByEmail]);

  const selected = threads.find((t) => t.id === selectedId) ?? filtered[0] ?? null;
  const selectedLead = selected ? leadsByEmail[selected.participantEmail] : undefined;
  const selectedName = selected ? displayName(selected.participantEmail, selectedLead) : "";
  const campaignName = selected?.messages.find((m) => m.campaignLead?.campaign)?.campaignLead?.campaign?.name;

  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId) ?? null;

  useEffect(() => {
    loadTemplates();
  }, []);

  useEffect(() => {
    setReplying(false);
  }, [selectedId]);

  async function loadTemplates() {
    setTemplatesLoading(true);
    try {
      const res = await fetch("/api/reply-templates");
      const data = await res.json();
      setTemplates(data.templates ?? []);
    } finally {
      setTemplatesLoading(false);
    }
  }

  function resetComposer() {
    if (editorRef.current) editorRef.current.innerHTML = "";
    setAttachments([]);
    setSelectedTemplateId("");
    setSelectedVariantMode("auto");
  }

  function applyTemplateToEditor(template: ReplyTemplate, variantMode: string) {
    const variant =
      variantMode === "auto"
        ? template.variants.reduce((best, v) => (v.sent < best.sent ? v : best), template.variants[0])
        : template.variants.find((v) => v.id === variantMode) ?? template.variants[0];
    if (!variant || !editorRef.current) return;
    editorRef.current.innerHTML = variant.bodyHtml;
    const existing = Array.isArray(variant.attachmentsJson) ? (variant.attachmentsJson as UploadedFile[]) : [];
    setAttachments(existing);
  }

  function handleTemplateChange(templateId: string) {
    setSelectedTemplateId(templateId);
    setSelectedVariantMode("auto");
    const t = templates.find((x) => x.id === templateId);
    if (t) applyTemplateToEditor(t, "auto");
  }

  function handleVariantChange(variantId: string) {
    setSelectedVariantMode(variantId);
    if (selectedTemplate) applyTemplateToEditor(selectedTemplate, variantId);
  }

  function focusEditor() {
    editorRef.current?.focus();
  }

  // The Browser pane (and some embedded webviews) don't support window.prompt,
  // so link/video insertion uses an inline popover instead of a native dialog.
  function openLinkPopup(mode: "link" | "video") {
    const sel = window.getSelection();
    savedSelectionRef.current = sel && sel.rangeCount > 0 ? sel.getRangeAt(0).cloneRange() : null;
    setLinkPopup({ mode, url: "", text: sel?.toString() ?? "" });
  }

  function restoreSelection() {
    focusEditor();
    const range = savedSelectionRef.current;
    if (range) {
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
  }

  function confirmLinkPopup() {
    if (!linkPopup || !linkPopup.url.trim()) {
      setLinkPopup(null);
      return;
    }
    const url = linkPopup.url.trim();
    if (linkPopup.mode === "link") {
      restoreSelection();
      document.execCommand(
        "insertHTML",
        false,
        `<a href="${url}" target="_blank" rel="noopener">${linkPopup.text.trim() || url}</a>`
      );
      setLinkPopup(null);
    } else {
      restoreSelection();
      fetch("/api/unibox/video-embed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      })
        .then((r) => r.json())
        .then((data) => {
          restoreSelection();
          document.execCommand("insertHTML", false, `${data.html}<br/>`);
        })
        .finally(() => setLinkPopup(null));
    }
  }

  async function uploadFile(file: File, kind: "file" | "video") {
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("kind", kind);
      const res = await fetch("/api/uploads", { method: "POST", body: form });
      const data = await res.json();
      if (data.upload) {
        setAttachments((prev) => [
          ...prev,
          {
            uploadId: data.upload.id,
            filename: data.upload.filename,
            mimeType: data.upload.mimeType,
            url: data.upload.url,
            sizeBytes: data.upload.sizeBytes,
          },
        ]);
      }
    } finally {
      setUploading(false);
    }
  }

  function removeAttachment(uploadId: string) {
    setAttachments((prev) => prev.filter((a) => a.uploadId !== uploadId));
  }

  async function sendReply() {
    if (!selected || !editorRef.current) return;
    const bodyHtml = editorRef.current.innerHTML.trim();
    if (!bodyHtml) return;
    setSending(true);
    try {
      await fetch(`/api/unibox/threads/${selected.id}/reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bodyHtml,
          bodyText: editorRef.current.innerText,
          attachments: attachments.map((a) => ({ uploadId: a.uploadId, filename: a.filename, mimeType: a.mimeType })),
          ...(selectedTemplate && selectedVariantMode !== "auto" ? { replyVariantId: selectedVariantMode } : {}),
          ...(selectedTemplate && selectedVariantMode === "auto" ? { autoPickFromTemplateId: selectedTemplate.id } : {}),
        }),
      });
      resetComposer();
      setReplying(false);
      router.refresh();
      loadTemplates();
    } finally {
      setSending(false);
    }
  }

  async function saveAsTemplate() {
    if (!editorRef.current) return;
    const bodyHtml = editorRef.current.innerHTML.trim();
    if (!bodyHtml) return;
    setSaving(true);
    try {
      const attachmentsJson = attachments.map((a) => ({ uploadId: a.uploadId, filename: a.filename, mimeType: a.mimeType, url: a.url }));
      if (saveMode === "new") {
        await fetch("/api/reply-templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: saveName || "Untitled follow-up",
            variants: [{ label: "A", bodyHtml, bodyText: editorRef.current.innerText, attachmentsJson }],
          }),
        });
      } else if (selectedTemplate) {
        await fetch(`/api/reply-templates/${selectedTemplate.id}/variants`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: saveLabel || "B", bodyHtml, bodyText: editorRef.current.innerText, attachmentsJson }),
        });
      }
      setShowSaveTemplate(false);
      setSaveName("");
      loadTemplates();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-full flex-col bg-zinc-950">
      {/* Top channel tabs */}
      <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-5 py-3">
        <div className="flex items-center gap-6">
          <span className="font-semibold text-zinc-100">Unibox</span>
          <nav className="flex items-center gap-5 text-sm">
            <span className="border-b-2 border-indigo-500 pb-3 -mb-3 font-medium text-zinc-100">Email</span>
            <span className="cursor-not-allowed pb-3 -mb-3 text-zinc-600">Website chat</span>
            <span className="cursor-not-allowed pb-3 -mb-3 text-zinc-600">Calls</span>
            <span className="cursor-not-allowed pb-3 -mb-3 text-zinc-600">SMS</span>
          </nav>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* Unibox-local sidebar */}
        <div className="flex w-44 shrink-0 flex-col justify-between border-r border-zinc-800 p-3">
          <div>
            {FOLDERS.map((f) => (
              <button
                key={f.key}
                onClick={() => setFolder(f.key)}
                className={`mb-0.5 block w-full rounded px-2 py-1.5 text-left text-sm ${
                  folder === f.key ? "bg-zinc-800 text-white" : "text-zinc-400 hover:bg-zinc-800/60"
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              onClick={() => setFolder("scheduled")}
              className={`mb-3 ml-3 block w-[calc(100%-0.75rem)] rounded px-2 py-1.5 text-left text-xs ${
                folder === "scheduled" ? "bg-zinc-800 text-white" : "text-zinc-500 hover:bg-zinc-800/60"
              }`}
            >
              ⏱ Scheduled
            </button>
            <div className="mt-2 border-t border-zinc-800 pt-2">
              <span className="block cursor-not-allowed rounded px-2 py-1.5 text-left text-sm text-zinc-600">📋 Pipeline</span>
              <span className="block cursor-not-allowed rounded px-2 py-1.5 text-left text-sm text-zinc-600">👤 Leads</span>
              <span className="block cursor-not-allowed rounded px-2 py-1.5 text-left text-sm text-zinc-600">☑ Tasks</span>
            </div>
          </div>
          <div className="border-t border-zinc-800 pt-2 text-xs text-zinc-600">Layout</div>
        </div>

        {/* Thread list */}
        <div className="flex w-80 shrink-0 flex-col border-r border-zinc-800">
          <div className="shrink-0 border-b border-zinc-800 p-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search"
              className="w-full rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none"
            />
            <div className="mt-2 flex items-center justify-between text-xs text-zinc-500">
              <span>
                {FOLDERS.find((f) => f.key === folder)?.label ?? "Scheduled"} · <span className="text-zinc-400">All campaigns</span>
              </span>
              <span>Filters</span>
            </div>
          </div>
          <div className="flex-1 overflow-y-auto">
            {filtered.map((t) => {
              const lead = leadsByEmail[t.participantEmail];
              const name = displayName(t.participantEmail, lead);
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className={`flex w-full items-start gap-3 border-b border-zinc-900 p-3 text-left ${
                    selected?.id === t.id ? "bg-zinc-900" : "hover:bg-zinc-900/50"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white ${avatarColor(
                      t.participantEmail
                    )}`}
                  >
                    {initials(name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-medium text-zinc-200">
                        {name}
                        {lead?.company && <span className="font-normal text-zinc-500"> · {lead.company}</span>}
                      </span>
                      <span className="shrink-0 text-[11px] text-zinc-600">
                        {t.lastMessageAt.toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                    </span>
                    <span className="block truncate text-xs text-zinc-500">{t.subject || "(No subject)"}</span>
                  </span>
                </button>
              );
            })}
            {filtered.length === 0 && <p className="p-4 text-sm text-zinc-500">Nothing here.</p>}
          </div>
        </div>

        {/* Detail / composer */}
        <div className="flex min-h-0 flex-1 flex-col">
          {selected ? (
            <>
              <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 px-5 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold text-white ${avatarColor(
                      selected.participantEmail
                    )}`}
                  >
                    {initials(selectedName)}
                  </span>
                  <span className="font-medium text-zinc-100">{selectedName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 rounded border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300">
                    👤 Lead ▾
                  </span>
                  <span className="cursor-not-allowed rounded p-1.5 text-zinc-500">⏱</span>
                  <span className="cursor-not-allowed rounded p-1.5 text-zinc-500">🗄</span>
                  <span className="cursor-not-allowed rounded p-1.5 text-zinc-500">⋯</span>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 px-5 pt-3">
                <h2 className="text-base font-medium text-zinc-100">{selected.subject || "(No subject)"}</h2>
                <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-indigo-300">
                  ✈ {campaignName ?? "Untitled Campaign"}
                </span>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
                <div className="space-y-4">
                  {selected.messages.map((m) => {
                    const msgAttachments = Array.isArray(m.attachmentsJson)
                      ? (m.attachmentsJson as { filename: string; mimeType?: string }[])
                      : [];
                    const senderName = m.direction === "OUTBOUND" ? m.fromEmail.split("@")[0] : selectedName;
                    return (
                      <div key={m.id} className="flex gap-3">
                        <span
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white ${avatarColor(
                            m.fromEmail
                          )}`}
                        >
                          {initials(senderName)}
                        </span>
                        <div className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 p-4 text-sm leading-relaxed">
                          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-xs text-zinc-500">
                            <span>
                              <span className="font-medium text-zinc-300">{m.fromEmail}</span> to {m.toEmail}
                            </span>
                            <span>{m.sentAt?.toLocaleString()}</span>
                          </div>
                          <div className="prose-invert [&_a]:text-indigo-400 [&_a]:underline" dangerouslySetInnerHTML={{ __html: m.bodyHtml }} />
                          {msgAttachments.length > 0 && (
                            <div className="mt-3 flex flex-wrap gap-1.5">
                              {msgAttachments.map((a, i) => (
                                <span key={i} className="rounded bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                                  📎 {a.filename}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {!replying && (
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      onClick={() => setReplying(true)}
                      className="flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
                    >
                      ↩ Reply
                    </button>
                    <button className="flex items-center gap-1.5 rounded border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800">
                      ↪ Forward
                    </button>
                  </div>
                )}

                {replying && (
                  <div className="mt-4 space-y-2 rounded-lg border border-zinc-800 bg-zinc-900 p-3">
                    {/* Template / A-B variant picker */}
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Select
                        value={selectedTemplateId}
                        onChange={handleTemplateChange}
                        placeholder={templatesLoading ? "Loading templates…" : "— Use a saved follow-up —"}
                        className="w-64"
                        options={templates.map((t) => ({
                          value: t.id,
                          label: `${t.name} (${t.variants.length} variant${t.variants.length !== 1 ? "s" : ""})`,
                        }))}
                      />

                      {selectedTemplate && selectedTemplate.variants.length > 1 && (
                        <Select
                          value={selectedVariantMode}
                          onChange={handleVariantChange}
                          className="w-56"
                          options={[
                            { value: "auto", label: "Auto-rotate (A/B balance)" },
                            ...selectedTemplate.variants.map((v) => ({
                              value: v.id,
                              label: `${v.label} — sent ${v.sent}${v.openRate !== null ? `, ${v.openRate}% opened` : ""}`,
                            })),
                          ]}
                        />
                      )}

                      {selectedTemplate && selectedTemplate.variants.length > 1 && (
                        <span className="text-zinc-500">
                          {selectedTemplate.variants
                            .map((v) => `${v.label}: ${v.sent} sent${v.openRate !== null ? ` / ${v.openRate}% open` : ""}`)
                            .join("   ·   ")}
                        </span>
                      )}
                    </div>

                    {/* Toolbar */}
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openLinkPopup("link")}
                        className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                      >
                        🔗 Link
                      </button>
                      <button
                        type="button"
                        onClick={() => openLinkPopup("video")}
                        className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                      >
                        ▶ Video link
                      </button>
                      <button
                        type="button"
                        onClick={() => videoFileInputRef.current?.click()}
                        className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                      >
                        🎬 Upload video
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
                      >
                        📎 Attach file
                      </button>
                      {uploading && <span className="text-xs text-zinc-500">Uploading…</span>}
                      <input
                        ref={fileInputRef}
                        type="file"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadFile(f, "file");
                          e.target.value = "";
                        }}
                      />
                      <input
                        ref={videoFileInputRef}
                        type="file"
                        accept="video/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) uploadFile(f, "video");
                          e.target.value = "";
                        }}
                      />
                    </div>

                    {linkPopup && (
                      <div className="flex flex-wrap items-center gap-2 rounded border border-zinc-700 bg-zinc-950 p-2 text-xs">
                        <span className="text-zinc-400">{linkPopup.mode === "link" ? "Link URL:" : "Video URL:"}</span>
                        <input
                          autoFocus
                          value={linkPopup.url}
                          onChange={(e) => setLinkPopup((p) => (p ? { ...p, url: e.target.value } : p))}
                          onKeyDown={(e) => e.key === "Enter" && confirmLinkPopup()}
                          placeholder="https://…"
                          className="w-56 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-200"
                        />
                        {linkPopup.mode === "link" && (
                          <input
                            value={linkPopup.text}
                            onChange={(e) => setLinkPopup((p) => (p ? { ...p, text: e.target.value } : p))}
                            onKeyDown={(e) => e.key === "Enter" && confirmLinkPopup()}
                            placeholder="Link text (optional)"
                            className="w-40 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-zinc-200"
                          />
                        )}
                        <button
                          type="button"
                          onClick={confirmLinkPopup}
                          className="rounded bg-indigo-600 px-2 py-1 text-zinc-100 hover:bg-indigo-500"
                        >
                          Insert
                        </button>
                        <button
                          type="button"
                          onClick={() => setLinkPopup(null)}
                          className="rounded border border-zinc-700 px-2 py-1 text-zinc-400 hover:bg-zinc-800"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    <div
                      ref={editorRef}
                      contentEditable
                      suppressContentEditableWarning
                      className="min-h-[120px] w-full rounded border border-zinc-700 bg-zinc-800 p-3 text-sm focus:outline-none"
                      data-placeholder="Write a reply…"
                    />

                    {attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {attachments.map((a) => (
                          <div key={a.uploadId} className="flex items-center gap-2 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-xs">
                            {isImage(a.mimeType) ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={a.url} alt={a.filename} className="h-6 w-6 rounded object-cover" />
                            ) : (
                              <span>📎</span>
                            )}
                            <span className="max-w-[160px] truncate text-zinc-300">{a.filename}</span>
                            <button onClick={() => removeAttachment(a.uploadId)} className="text-zinc-500 hover:text-red-400">
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        onClick={sendReply}
                        disabled={sending}
                        className="flex items-center gap-1.5 rounded bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                      >
                        ↩ {sending ? "Sending…" : "Reply"}
                      </button>
                      <button
                        onClick={() => setShowSaveTemplate((s) => !s)}
                        className="rounded border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800"
                      >
                        Save as template…
                      </button>
                      <button
                        onClick={() => setReplying(false)}
                        className="rounded px-3 py-1.5 text-sm text-zinc-500 hover:text-zinc-300"
                      >
                        Cancel
                      </button>
                    </div>

                    {showSaveTemplate && (
                      <div className="rounded border border-zinc-700 bg-zinc-950 p-3 text-sm">
                        <div className="mb-2 flex gap-4 text-xs">
                          <label className="flex items-center gap-1.5">
                            <input type="radio" checked={saveMode === "new"} onChange={() => setSaveMode("new")} />
                            New template
                          </label>
                          <label className="flex items-center gap-1.5">
                            <input
                              type="radio"
                              checked={saveMode === "variant"}
                              onChange={() => setSaveMode("variant")}
                              disabled={!selectedTemplate}
                            />
                            Add as A/B variant of &quot;{selectedTemplate?.name ?? "— pick a template above —"}&quot;
                          </label>
                        </div>
                        {saveMode === "new" ? (
                          <input
                            value={saveName}
                            onChange={(e) => setSaveName(e.target.value)}
                            placeholder="Template name, e.g. Pricing follow-up"
                            className="w-full rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-sm"
                          />
                        ) : (
                          <input
                            value={saveLabel}
                            onChange={(e) => setSaveLabel(e.target.value)}
                            placeholder="Variant label, e.g. B"
                            className="w-24 rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-sm"
                          />
                        )}
                        <button
                          onClick={saveAsTemplate}
                          disabled={saving || (saveMode === "variant" && !selectedTemplate)}
                          className="mt-2 rounded bg-zinc-700 px-3 py-1 text-xs hover:bg-zinc-600 disabled:opacity-50"
                        >
                          {saving ? "Saving…" : "Save"}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : (
            <p className="p-6 text-sm text-zinc-500">Select a thread.</p>
          )}
        </div>
      </div>
    </div>
  );
}
