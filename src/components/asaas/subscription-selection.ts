import type { ImportChoice, ImportContact, ImportItem, ImportPreview } from "@/lib/asaas-import";

export const selectionLimit = 100;
export const views = {
  all: "Todas",
  ready: "Prontas",
  pending: "Revisar contato",
  linked: "Já no CRM",
};

export type SubscriptionRow = ImportItem & {
  // undefined = sem decisão, null = acompanhar explicitamente sem contato.
  destination?: ImportContact | null;
  manual: boolean;
  selected: boolean;
};

export function status(row: SubscriptionRow) {
  return row.linked ? "linked" : row.destination === undefined ? "pending" : "ready";
}

export function addPage(rows: SubscriptionRow[], page: ImportPreview, initial = false) {
  const byId = new Map(rows.map(row => [row.id, row]));
  let remaining = selectionLimit - rows.filter(row => row.selected).length;
  for (const item of page.items) {
    const old = byId.get(item.id);
    // Consultar uma fatura pode trazer outra vez uma assinatura já revisada.
    if (old && !item.linked) {
      if (item.invoiceNumber) byId.set(item.id, { ...old, invoiceNumber: item.invoiceNumber });
      continue;
    }
    const certain = page.canLinkContacts && !item.reason &&
      (item.match === "document" || item.match === "payer");
    const destination = certain ? item.contact ?? undefined : undefined;
    const selected = initial && item.status === "ACTIVE" && !item.linked && !!destination && remaining > 0;
    if (selected) remaining--;
    byId.set(item.id, { ...item, destination, selected, manual: false });
  }
  return [...byId.values()];
}

export function selectRows(rows: SubscriptionRow[], group: SubscriptionRow[], selected: boolean) {
  const ids = new Set(group.map(row => row.id));
  return rows.map(row => ids.has(row.id) && status(row) === "ready" ? { ...row, selected } : row);
}

export function resolveRows(rows: SubscriptionRow[], group: SubscriptionRow[], destination: ImportContact | null) {
  const ids = new Set(group.map(row => row.id));
  return rows.map(row => ids.has(row.id) && !row.linked
    ? { ...row, destination, manual: true, selected: true } : row);
}

export function chosen(rows: SubscriptionRow[]): ImportChoice[] {
  return rows.filter(row => row.selected && status(row) === "ready").map(row => ({
    id: row.id, customer: row.customer, description: row.description, value: row.value,
    cycle: row.cycle, nextDueDate: row.nextDueDate, status: row.status,
    contactId: row.destination?.id ?? null,
  }));
}

const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const numberTerm = (s: string) => /^#?\d+$/.test(s.trim()) ? s.trim().replace(/^#/, "") : "";
export function searchRows(rows: SubscriptionRow[], query: string) {
  const term = normalize(query.trim());
  const invoice = numberTerm(term);
  if (!term) return rows;
  return rows.filter(row =>
    invoice && row.invoiceNumber?.replace(/^0+/, "") === invoice.replace(/^0+/, "") ||
    normalize([row.name, row.description, row.id, row.destination?.name].join(" ")).includes(term)
  );
}
