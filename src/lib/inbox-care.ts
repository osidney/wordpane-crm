import type { ConversationDto, MessageDto } from "./types";
export type Identity = {
  name: string;
  photo?: string | null;
  template?: string;
  role?: string;
  teams?: string[];
};
export type TurnSummary = {
  state: string;
  agent: string | null;
  at: string;
  mode: string;
  fresh: boolean;
};
export type CareDirectory = {
  agents: Record<string, Identity>;
  transfers?:Record<string,{from:string;to:string;at:string}[]>;
  turns: Record<string, TurnSummary>;
};
export type Person = Identity & { kind: string; at?: string };
export const emptyCare: CareDirectory = { agents: {}, turns: {} };
export function attendant(
  c: ConversationDto,
  owner: Identity | undefined,
  info: CareDirectory,
): Person {
  const t = info.turns[c.id],
    a = t?.agent ? info.agents[t.agent] : undefined;
  const human = {
    name: owner?.name ?? "Sem responsável",
    ...owner,
    kind: "Responsável",
  };
  if (c.archived) return { ...human, kind: "Encerrada" };
  if (c.group) return human;
  if (c.handoffAt || !c.aiEnabled)
    return {
      ...human,
      kind: owner
        ? "IA pausada"
        : c.handoffAt
          ? "Aguardando humano"
          : "IA pausada",
    };
  if (!t || !t.fresh) return human;
  if (t.state === "manual") return { ...human, kind: "Equipe humana" };
  if (t.state === "human" && t.mode === "auto")
    return { ...human, kind: "Aguardando humano" };
  if (t.mode === "observe") return { ...human, kind: "Observação" };
  if (
    !a ||
    !["sent", "approved", "pending", "thinking", "sending"].includes(t.state)
  )
    return human;
  return {
    ...a,
    at: t.at,
    kind:
      t.state === "pending"
        ? "Aguardando aprovação"
        : t.mode === "copilot"
          ? "Copiloto"
          : t.state === "sent"
            ? "IA · última resposta"
            : t.state === "approved"
              ? "IA · aprovada"
              : "IA atendendo",
  };
}
export function author(
  m: MessageDto,
  members: IdentityMap,
  info: CareDirectory,
): Person | undefined {
  if (m.direction !== "out") return;
  if (m.aiGenerated || m.origin === "ai") {
    const a = m.agentTrace?.agentId
      ? info.agents[m.agentTrace.agentId]
      : undefined;
    return {
      ...a,
      name: m.agentTrace?.agent || a?.name || "Assistente virtual",
      kind: "IA",
    };
  }
  const member = m.operatorId ? members[m.operatorId] : undefined;
  if (member) return { ...member, kind: "Equipe" };
  if (m.origin === "manual") return { name: "Celular", kind: "Equipe" };
}
export type IdentityMap = Record<string, Identity>;
