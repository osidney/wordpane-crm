import { createHash } from "node:crypto";

export function groupSizes(total: number, alternatives: { quantity: number }[]) {
  const quantities = alternatives.map((group) => group.quantity);
  return [total - quantities.reduce((sum, n) => sum + n, 0), ...quantities];
}

/** The seed shuffles recipients independently of their name, creation or funnel order. */
export function assignVariants(campaignId: string, contactIds: string[], sizes: number[]) {
  if (sizes.length === 1) return new Map(contactIds.map((id) => [id, 1]));
  const shuffled = contactIds.map((id) => ({
    id,
    order: createHash("sha256").update(campaignId + ":" + id).digest("hex"),
  })).sort((a, b) => a.order.localeCompare(b.order));
  const assignments = new Map<string, number>();
  let start = 0;
  sizes.forEach((size, index) => {
    for (const contact of shuffled.slice(start, start + size)) assignments.set(contact.id, index + 1);
    start += size;
  });
  return assignments;
}
