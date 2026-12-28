import { randomUUID } from "crypto";
import { getEnv } from "../env";

/** 1x1 transparent GIF, served by /api/t/open/[pixelId]. */
export const TRANSPARENT_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBTAA7",
  "base64"
);

export function newTrackingPixelId(): string {
  return randomUUID();
}

export function injectOpenPixel(html: string, pixelId: string): string {
  const base = getEnv().APP_BASE_URL;
  const img = `<img src="${base}/api/t/open/${pixelId}" width="1" height="1" alt="" style="display:none" />`;
  return html.includes("</body>") ? html.replace("</body>", `${img}</body>`) : `${html}${img}`;
}

/** Rewrite every http(s) link in the HTML to go through our click-tracking
 * redirect first, so click rate can be measured per message. */
export function injectClickTracking(html: string, messageId: string): string {
  const base = getEnv().APP_BASE_URL;
  return html.replace(/href="(https?:\/\/[^"]+)"/g, (_match, url: string) => {
    const redirect = `${base}/api/t/click/${messageId}?u=${encodeURIComponent(url)}`;
    return `href="${redirect}"`;
  });
}

/** Appends a one-click unsubscribe footer; required for any real cold-email
 * sending, not just a nicety. */
export function injectUnsubscribeFooter(html: string, campaignLeadId: string): string {
  const base = getEnv().APP_BASE_URL;
  const link = `${base}/api/unsubscribe/${campaignLeadId}`;
  const footer = `<p style="font-size:11px;color:#888;margin-top:24px;">
    <a href="${link}" style="color:#888;">Unsubscribe</a>
  </p>`;
  return html.includes("</body>") ? html.replace("</body>", `${footer}</body>`) : `${html}${footer}`;
}
