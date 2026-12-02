import { normalizeMx } from "@/lib/meta/client";
export type PortalClient = {
  id: number;
  name: string;
  phone: string;
  status: string;
};
export type LocalClient = {
  id: string;
  phone: string | null;
  waIdentity: string;
  archivedAt: Date | null;
  baseUrl: string | null;
  clientId: number | null;
};
export type PreviewRow = PortalClient & {
  action: "create" | "link" | "existing" | "review";
  reason: string;
  contactId: string | null;
};
export function internationalPhone(raw: string, cc: string) {
  if (!/^[+\d\s().-]+$/.test(raw) || !raw.trim()) return "";
  const number = raw.replace(/\D/g, ""),
    code = cc.replace(/^\+/, "").trim();
  let whole = "";
  if (raw.trim().startsWith("+")) whole = number;
  else if (number.startsWith("00")) whole = number.slice(2);
  else if (/^[1-9]\d{0,2}$/.test(code)) {
    if (code === "55") {
      if (/^[1-9]\d{9,10}$/.test(number)) whole = code + number;
      else if (/^55[1-9]\d{9,10}$/.test(number)) whole = number;
    } else whole = code + number;
  }
  return /^[1-9]\d{7,14}$/.test(whole) ? normalizeMx(whole) : "";
}
export function importPlan(
  clients: PortalClient[],
  local: LocalClient[],
  base: string,
  status: string
): PreviewRow[] {
  const counts = new Map<string, number>(),
    phones = new Map<string, LocalClient[]>(),
    links = new Map<number, LocalClient[]>();
  for (const r of clients) counts.set(r.phone, (counts.get(r.phone) ?? 0) + 1);
  for (const c of local) {
    const address = c.waIdentity.replace(/^uazacct:[\w-]+:/, "");
    for (const p of new Set(
      [c.phone, address]
        .filter((v): v is string => !!v && /^[+\d\s().-]+$/.test(v))
        .map((v) => normalizeMx(v.replace(/\D/g, "")))
    ))
      phones.set(p, [...(phones.get(p) ?? []), c]);
    if (c.baseUrl === base && c.clientId)
      links.set(c.clientId, [...(links.get(c.clientId) ?? []), c]);
  }
  return clients
    .filter((r) => status === "all" || r.status === status)
    .map((r) => {
      const hits = phones.get(r.phone) ?? [],
        prior = links.get(r.id) ?? [],
        c = hits[0];
      const reason = !r.phone
        ? "Telefone ausente ou sem DDI válido"
        : counts.get(r.phone)! > 1
          ? "Telefone compartilhado no ClientFence"
          : hits.length > 1
            ? "Mais de um contato no canal"
            : c?.archivedAt
              ? "Contato arquivado"
              : prior.some((p) => p.id !== c?.id)
                ? "Cliente já vinculado a outro contato neste canal"
                : c?.baseUrl && (c.baseUrl !== base || c.clientId !== r.id)
                  ? "Contato vinculado a outro cadastro"
                  : "";
      return {
        ...r,
        contactId: c?.id ?? null,
        reason,
        action: reason
          ? "review"
          : prior.length
            ? "existing"
            : c
              ? "link"
              : "create",
      };
    });
}
