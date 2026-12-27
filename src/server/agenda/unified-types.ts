import type { SessionContext } from "@/lib/auth/session";
import { dayIsoInTz, timeInTz } from "@/lib/time/slots";
import type { AgendaEntry } from "./events";

export type UnifiedInput = {
  org: string;
  viewer: SessionContext;
  start: Date;
  end: Date;
  timezone: string;
  team: boolean;
  memberId: string;
  modules: Set<string>;
};
export const extraLabels = {
  training: "Cursos e treinamentos",
  social: "Publicações",
  editorial: "Fila editorial",
  management: "Gestão por IA",
  outreach: "Abordagens",
  return: "Conversas adiadas",
  followup: "Follow-ups",
  agent: "Agentes de IA",
  sla: "Prazos de SLA",
  survey: "Pesquisas",
  call: "Ligações",
  renewal: "Renovações",
  contract: "Contratos",
  service: "Serviços",
  invoice: "Notas fiscais",
  birthday: "Aniversários",
  delivery: "Entregas",
  order: "Pedidos",
  package: "Pacotes",
  billing: "Recorrências",
} as const;
export type ExtraKind = keyof typeof extraLabels;
export type Metadata = {
  businessModule?: import("@/lib/business-conversation").ConversationBusiness;
  automatic?: boolean;
  owner?: string;
  channel?: string;
  customer?: string;
  attention?: boolean;
  failed?: boolean;
  agent?: string;
  channels?: string[];
  instant?: number;
  avatar?: string;
};
export type UnifiedEntry = AgendaEntry & { kind: ExtraKind };
export function event(
  input: UnifiedInput,
  {
    at,
    href,
    ...rest
  }: Metadata & {
    id: string;
    kind: ExtraKind;
    at: Date | string;
    name: string;
    description: string;
    status: string;
    href: string;
    automatic: boolean;
  },
): UnifiedEntry {
  const dateOnly = typeof at === "string" && /^\d{4}-\d\d-\d\d$/.test(at);
  const stamp = new Date(at);
  return {
    ...rest,
    day: dateOnly ? at : dayIsoInTz(stamp, input.timezone),
    time: dateOnly ? "" : timeInTz(stamp.toISOString(), input.timezone),
    instant: dateOnly ? undefined : stamp.getTime(),
    recordHref: href,
    recordLabel:
      rest.kind === "social"
        ? "Ver publicação"
        : rest.kind === "editorial"
          ? "Ver pauta"
          : "Abrir registro",
  };
}
