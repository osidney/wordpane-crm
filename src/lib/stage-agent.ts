export type StageAgent = { id: string; name: string; template?: string };
export type StageMove = {
  id: string;
  agent: StageAgent | null;
  from: string;
  to: string;
  stage: string | null;
  at: string;
  latest: boolean;
};
export type MovingLead = {
  id: string;
  stageId: string;
  contact: { name: string };
  moves?: StageMove[];
};

export function lastAgentMove(lead: MovingLead) {
  return lead.moves?.find((m) => m.latest && m.stage === lead.stageId);
}

export function agentTimeline(leads: MovingLead[]) {
  return leads
    .flatMap((lead) =>
      (lead.moves ?? []).map((move) => ({
        ...move,
        leadId: lead.id,
        customer: lead.contact.name,
      })),
    )
    .sort(
      (a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id),
    );
}

// Primeira consulta estabelece a base. Reordenações, filtros e novos acessos
// não são evidência de uma movimentação ao vivo.
export function newAgentMoves(previous: MovingLead[], next: MovingLead[]) {
  const old = new Map(previous.map((l) => [l.id, l]));
  return next.flatMap((lead) => {
    const before = old.get(lead.id);
    if (!before) return [];
    const move = lastAgentMove(lead);
    return move &&
      before.stageId !== lead.stageId &&
      move.id !== lastAgentMove(before)?.id
      ? [move.id]
      : [];
  });
}
