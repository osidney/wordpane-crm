import { expect, it } from "vitest";
import { independentReply, stageRefusal } from "@/server/ai/action-refusal";
import type { Output } from "@/lib/agent-team";

const move: Output = {
  action: "stage", detail: "qualificacao", reply: "Como os clientes chegam até vocês?", summary: "",
};
const issue = stageRefusal({ ok: false, status: 409, code: "funnel_criteria", message: "Falta o campo Nicho." }).issue;

it.each(["Movi a negociação.", "Seu cadastro já está na fase de qualificação.",
  "Já passei seu contato para o comercial.", "Nossa equipe vai te ligar amanhã.",
  "Tarefa criada!", "Reunião agendada.", "Tudo certo, já fiz."])(
  "não confirma efeito sem comprovação em %s", reply => {
    expect(independentReply({ ...move, reply }, false, issue)).toBe(false);
  },
);

it.each(["Você já tem um funil de vendas?", "Qual etapa do seu atendimento demora mais?"])(
  "preserva perguntas de diagnóstico em %s", reply => {
    expect(independentReply({ ...move, reply }, false, issue)).toBe(true);
  },
);

it("não contorna fluxos fixos, troca de contexto, pausa nem ações comerciais", () => {
  expect(independentReply(move, true, issue)).toBe(false);
  for (const code of ["ai_paused", "funnel_conflict", "herramienta_apagada"] as const) {
    expect(independentReply(move, false, stageRefusal({ ok: false, status: 409, code, message: "" }).issue)).toBe(false);
  }
  for (const action of ["billing", "booking", "offer", "discount", "followup", "human"] as const)
    expect(independentReply({ ...move, action }, false, issue)).toBe(false);
  const plan = [{ action: "offer", detail: "Plano" }, { action: "stage", detail: "qualificacao" }] as const;
  expect(independentReply({ ...move, ...plan[0], plan: [...plan] }, false, issue)).toBe(false);
});
