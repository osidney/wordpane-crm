export const salvyStatus = {
  active: "Ativa",
  available: "Disponível",
  pending: "Pendente",
  "partial-block": "Restrita",
  blocked: "Bloqueada",
  canceled: "Cancelada",
} as const;

export type SalvyLine = {
  id: string;
  name: string;
  number: string;
  status: keyof typeof salvyStatus;
};
export type SalvyOrder = { name: string; areaCode: number; started: number };
export type SalvyMode = "demo" | "test" | "prod";
export type SalvyPage = {
  local: boolean;
  connection?: {
    revision: string;
    mode: SalvyMode;
    pending: SalvyOrder | null;
    last4: string;
    meta: { phone: string; active: boolean } | null;
  };
  directory?: { lines: SalvyLine[]; page: number; pages: number };
  codes?: number[];
  warning?: string;
};

export function metaLink(
  line: SalvyLine,
  account: NonNullable<SalvyPage["connection"]>,
) {
  if (account.mode !== "prod") return "simulation";
  const phone = line.number.replace(/\D/g, "");
  if (!["active", "available"].includes(line.status)) return "invalid";
  if (!/^55\d{10,11}$/.test(phone)) return "invalid";
  if (account.meta) {
    if (account.meta.phone.replace(/\D/g, "") !== phone) return "conflict";
    return account.meta.active ? "connected" : "reconnect";
  }
  return "ready";
}
