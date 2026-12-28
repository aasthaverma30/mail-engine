/** Email clients (Gmail, Outlook) strip <video>/autoplay content, so every
 * real cold-email tool "embeds" a video as a clickable thumbnail instead.
 * YouTube publishes a thumbnail at a predictable URL with no API key needed;
 * other hosts (Loom, Vimeo, a raw link) fall back to a styled button link. */
function youtubeId(url: string): string | null {
  const m = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  return m?.[1] ?? null;
}

export function buildVideoEmbedHtml(url: string): string {
  const id = youtubeId(url);
  if (id) {
    return `<a href="${url}" style="text-decoration:none;display:inline-block;" target="_blank" rel="noopener">
      <div style="position:relative;max-width:320px;">
        <img src="https://img.youtube.com/vi/${id}/hqdefault.jpg" width="320" alt="Watch video" style="display:block;border-radius:8px;" />
      </div>
      <div style="margin-top:6px;color:#4f46e5;font-weight:600;font-size:13px;">▶ Watch video</div>
    </a>`;
  }
  return `<a href="${url}" target="_blank" rel="noopener" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#fff;border-radius:6px;text-decoration:none;font-size:13px;font-weight:600;">▶ Watch video</a>`;
}
