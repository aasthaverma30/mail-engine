import { prisma } from "./db";

/** For real A/B testing, exposure must balance across variants over time —
 * always picking "A" first would starve "B" of data. Picks whichever variant
 * of this template has been sent the fewest times so far. */
export async function pickLeastUsedVariant(templateId: string) {
  const variants = await prisma.replyTemplateVariant.findMany({ where: { templateId } });
  if (variants.length === 0) return null;
  if (variants.length === 1) return variants[0];

  const counts = await Promise.all(
    variants.map((v) => prisma.message.count({ where: { replyVariantId: v.id } }))
  );
  let best = variants[0];
  let bestCount = counts[0];
  for (let i = 1; i < variants.length; i++) {
    if (counts[i] < bestCount) {
      best = variants[i];
      bestCount = counts[i];
    }
  }
  return best;
}
