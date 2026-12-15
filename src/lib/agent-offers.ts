import { z } from "zod";
import { proposalInput, total, type Product } from "@/lib/proposals";
export const offer = z.strictObject({
  id: z.uuid(),
  discount: z.int().min(0).max(50),
  items: z
    .array(
      z.strictObject({
        id: z.uuid(),
        unitCents: z.int().positive(),
        quantity: z.int().min(1).max(100000),
      }),
    )
    .min(1)
    .max(100),
});
export type Offer = z.infer<typeof offer>;
export type Extra = { base: string; extra: string; reason: string };
export type Offers = {
  products: Product[];
  pairs: Extra[];
  declined: string[];
  agent: string;
  limit: number;
};
export const discounted = (cents: number, discount: number) =>
  Math.round((cents * (100 - discount)) / 100);
export function priced(items: Offer["items"], discount: number) {
  return total(
    items.map((i) => ({
      ...i,
      productId: i.id,
      name: "",
      description: "",
      unitCents: discounted(i.unitCents, discount),
    })),
  );
}
export function compose(
  input: Offer,
  catalog: Product[],
  contactId: string,
  date: string,
) {
  const parsed = offer.safeParse(input);
  if (!parsed.success) return null;
  const seen = new Set<string>();
  const items = [];
  for (const row of parsed.data.items) {
    const product = catalog.find((p) => p.id === row.id);
    if (
      !product ||
      seen.has(row.id) ||
      row.unitCents !== product.unitCents ||
      catalog.some(
        (p) =>
          p.id !== row.id &&
          p.name.trim().toLowerCase() === product.name.trim().toLowerCase(),
      )
    )
      return null;
    seen.add(row.id);
    items.push({
      productId: product.id,
      name: product.name,
      description: product.description,
      quantity: row.quantity,
      unitCents: discounted(product.unitCents, input.discount),
    });
  }
  const result = proposalInput.safeParse({
    title:
      items.length === 1
        ? items[0]?.name
        : "Proposta comercial · " + items.length + " itens",
    items,
    contactId,
    visibleFields: [],
    billingType: "PIX",
    validUntil: date,
    dueDate: date,
  });
  return result.success ? result.data : null;
}
export function suggest(data: Offers, selected: string[]) {
  const skip = new Set([...selected, ...data.declined]);
  const suggestions = [];
  for (const pair of data.pairs) {
    if (!selected.includes(pair.base) || skip.has(pair.extra)) continue;
    const base = data.products.find((p) => p.id === pair.base),
      extra = data.products.find((p) => p.id === pair.extra);
    if (!base || !extra || extra.unitCents <= 0 || !pair.reason.trim())
      continue;
    skip.add(pair.extra);
    suggestions.push({ base, extra, reason: pair.reason });
  }
  return suggestions;
}
