import type { Lead } from "@prisma/client";

/**
 * Replace {{firstName}}, {{company}}, etc. with lead fields. Unknown or empty
 * tokens fall back to an empty string rather than leaving "{{foo}}" visible,
 * since a half-merged template is worse than a slightly blunter sentence.
 */
export function personalize(template: string, lead: Lead): string {
  const fields: Record<string, string> = {
    firstName: lead.firstName ?? "",
    lastName: lead.lastName ?? "",
    company: lead.company ?? "",
    title: lead.title ?? "",
    website: lead.website ?? "",
    email: lead.email,
  };
  const custom = (lead.customFields as Record<string, unknown> | null) ?? {};
  for (const [key, value] of Object.entries(custom)) {
    if (typeof value === "string" || typeof value === "number") {
      fields[key] = String(value);
    }
  }
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_match, key: string) => fields[key] ?? "");
}

/** Weighted random pick among a step's A/B variants (first call per lead;
 * the assignment is then stuck in CampaignLead.variantLabelByStep). */
export function pickVariant<T extends { label: string; weight: number }>(variants: T[]): T {
  const total = variants.reduce((sum, v) => sum + v.weight, 0);
  let roll = Math.random() * total;
  for (const variant of variants) {
    roll -= variant.weight;
    if (roll <= 0) return variant;
  }
  return variants[variants.length - 1];
}
