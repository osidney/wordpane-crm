import { createHash } from "node:crypto";

import type { Spec } from "@/lib/wa-campaign";

export function groupSizes(total: number, alternatives: { quantity: number }[], mode: Spec["distribution"] = "manual") {
  if (mode === "balanced") {
    const groups = alternatives.length + 1;
    return Array.from({ length: groups }, (_, i) => Math.floor(total / groups) + Number(i < total % groups));
  }
  const quantities = alternatives.map((group) => group.quantity);
  return [total - quantities.reduce((sum, n) => sum + n, 0), ...quantities];
}

export function planExperiment(total: number, spec: Spec) {
  const alternatives = spec.alternatives ?? [];
  const groups = groupSizes(total, alternatives, spec.distribution);
  let groupError: string | undefined;
  if (groups.length > 1 && groups.some(size => size < 1)) {
    groupError = `O público elegível tem ${total} contato(s). Reserve pelo menos um contato para cada variação, incluindo a variação A.`;
  } else if (groups.length > 1) {
    const messages = [spec.first, ...alternatives.map(group => group.message)];
    const versions = messages.map(message => JSON.stringify(message));
    if (new Set(versions).size < versions.length)
      groupError = "Duas variações são idênticas. Altere a mensagem ou remova a versão repetida.";
  }
  return { groups, groupError };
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
