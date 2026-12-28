import type { Document, Summary } from "@/lib/proposals";

export type Filter = "" | "draft" | "published" | "accepted" | "open" | "soon" | "expired";
export type Order = "recent" | "validity" | "value" | "customer";

export function searchKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
}

// ISO calendar dates from the server, independent of the browser's UTC offset.
export function validity(item: Summary, today: string) {
  if (item.status !== "published") return null;
  return (Date.parse(item.validUntil) - Date.parse(today)) / 86_400_000;
}

export function matches(item: Summary, filter: Filter, today: string) {
  const days = validity(item, today);
  if (filter === "soon") return days !== null && days >= 0 && days <= 3;
  if (filter === "expired") return days !== null && days < 0;
  if (filter === "open") return days !== null && days >= 0;
  return !filter || filter === item.status;
}

export function proposalDirectory(list: Summary[], today: string, search: string, filter: Filter, order: Order) {
  const term = searchKey(search);
  const rows = list.filter(item => matches(item, filter, today) &&
    searchKey([item.title, item.customerName, item.dealTitle, item.id].join(" ")).includes(term));
  if (order === "value") rows.sort((a,b) => b.totalCents - a.totalCents);
  if (order === "customer") rows.sort((a,b) => a.customerName.localeCompare(b.customerName, "pt-BR"));
  if (order === "validity") rows.sort((a,b) =>
    Number(matches(b,"open",today)) - Number(matches(a,"open",today)) || a.validUntil.localeCompare(b.validUntil));
  return rows;
}

// A new offer carries only the commercial content, never the original id, links or acceptance.
export function proposalTemplate(doc: Document) {
  const {title, description, items, terms, deliveryTerms, billingType} = doc;
  return {title, description, items, terms, deliveryTerms, billingType};
}
