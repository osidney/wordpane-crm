import type { MailSettings, Report } from "@/lib/email-marketing/campaign";
import type { AudienceList } from "@/lib/email-marketing/audience";
import type { SavedEmailItem } from "./editor";
export type EmailPermissions = {
  create: boolean;
  edit: boolean;
  send: boolean;
  analyze: boolean;
  configure: boolean;
};
export type StudioData = {
  items: Report[];
  currency: string;
  includeSales: boolean;
  lists: AudienceList[];
  templates: SavedEmailItem[];
  settings: MailSettings;
  canConfigure: boolean;
  canAutomate: boolean;
};
export type Review = { token: string; count: number; excluded: number | null; errors: string[] };
export async function api<T>(body?: unknown, query = ""): Promise<T> {
  const res = await fetch(
    "/api/email-marketing" + query,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  const value = await res.json().catch(() => null);
  if (!res.ok || !value) throw new Error(value?.error?.message ?? "Não foi possível concluir a operação.");
  return value as T;
}
export const number = (n: number) => n.toLocaleString("pt-BR");
export const pct = (n: number, d: number) =>
  d ? (n / d).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }) : "—";
export const brDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "America/Sao_Paulo",
      })
    : "—";
export const failure = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado. Tente novamente.");
