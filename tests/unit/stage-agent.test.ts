import { expect, it } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { agentTimeline, lastAgentMove, newAgentMoves } from "@/lib/stage-agent";
import { AgentMoves, MoveBadge } from "@/components/pipeline/agent-moves";

const before = { id: "l", stageId: "a", contact: { name: "Exemplo" } };
const move = {
  id: "e",
  from: "Novo",
  to: "Qualificação",
  stage: "b",
  latest: true,
  at: "2026-12-17T12:34:00Z",
  agent: { id: "1", name: "Lia", template: "lia" },
};
const after = { ...before, stageId: "b", moves: [move] };

it("identifica o avanço confirmado sem alertar na primeira consulta ou na repetição", () => {
  expect(newAgentMoves([], [after])).toEqual([]);
  expect(newAgentMoves([before], [after])).toEqual(["e"]);
  expect(newAgentMoves([after], [after])).toEqual([]);
  expect(newAgentMoves([before], [{ ...after, moves: [] }])).toEqual([]);
});

it("não atribui à IA uma movimentação manual posterior nem um arraste otimista", () => {
  expect(lastAgentMove({ ...after, stageId: "c" })).toBeUndefined();
  const manual = { ...after, moves: [{ ...move, latest: false }] };
  expect(lastAgentMove(manual)).toBeUndefined();
  expect(agentTimeline([manual])[0]?.agent?.name).toBe("Lia");
});

it("mostra somente movimentos das negociações filtradas, mais recente primeiro", () => {
  const recent = {
    ...after,
    id: "other",
    moves: [{ ...move, id: "r", at: "2026-12-18T12:34:00Z" }],
  };
  expect(agentTimeline([after, recent]).map((m) => m.id)).toEqual(["r", "e"]);
  expect(agentTimeline([after]).map((m) => m.id)).toEqual(["e"]);
  expect(render(h(AgentMoves, { leads: [before], open: () => {} }))).toBe("");
});

it("exibe nome, retrato, etapas e horário, sem inventar um agente para registros antigos", () => {
  const html = render(h(MoveBadge, { move }));
  for (const token of [
    "Lia",
    "agent-portraits/lia.webp",
    "Novo → Qualificação",
    move.at,
  ])
    expect(html).toContain(token);
  const unknown = render(h(MoveBadge, { move: { ...move, agent: null } }));
  expect(unknown).toContain("Automação");
  expect(unknown).not.toContain("Lia");
});
