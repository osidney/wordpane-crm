import type { CardLayout } from "@/lib/wa-carousel";
import type { Spec, Filters } from "@/lib/wa-campaign";
import type { UazInteractive } from "@/lib/uazapi-interactive";
export type CampaignRow = {
  id: string;
  revision: string;
  name: string;
  state: string;
  due: string | null;
  todayAttempts: number;
  inWindow: boolean;
  resumeAt?: string | null;
  spec: Spec;
  total: number;
  sent: number;
  replies: number;
  delivered: number;
  seen: number;
  attention: number;
};
export type Overview = {
  connections: { id: string; name: string; provider: string }[];
  campaigns: CampaignRow[];
  models: { id: string; name: string; content: UazInteractive }[];
  official: {
    id: string;
    name: string;
    body: string;
    cards?: CardLayout[];
    language: string;
  }[];
  stages: {
    color?: string | null;
    id: string;
    name: string;
    funnel: string;
    kind: string;
    funnel_name: string;
  }[];
  owners: { id: string; name: string }[];
  segments: { id: string; name: string; filters: Filters }[];
};
export type Preview = {
  groupError?: string;
  pending: {id:string;name:string;phone:string}[];
  groups: number[];
  count: number;
  sample: string[];
  excluded: Record<string, number>;
  token: string;
};
export const labels: Record<string, string> = {
  draft: "Rascunho",
  scheduled: "Programada",
  paused: "Pausada",
  completed: "Concluída",
  sent: "Enviada",
  pending: "Na fila",
  skipped: "Excluída",
  sending: "Em envio",
  uncertain: "Conferir envio",
  read: "Lida",
  delivered: "Entregue",
  failed: "Falhou",
};
export async function request<T>(suffix = "", body?: unknown): Promise<T> {
  const res = await fetch("/api/campaigns" + suffix, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(
      data.error?.message || "Não foi possível consultar a campanha.",
    );
  return data;
}
