import { describe, expect, it } from "vitest";
import { TEAM_PAUSE_CODES, teamPauseReason } from "@/lib/agent-pause";
import { humanIntent, humanKeywords } from "@/lib/agent-handoff";
import { configSchema, route } from "@/lib/agent-team";
import { HANDOFF_LABEL } from "@/lib/analytics";
import { textoTraspaso } from "@/lib/eventos-hilo";
import { decidirVuelta } from "@/server/inbox/reactivacion";

const flags = {
  overBudget: false, cycle: false, limited: false, audioUnavailable: false,
  modelHandoff: false,
};

describe("Motivos das pausas da equipe", () => {
  it("diferencia regra, erro, orçamento, limites e encaminhamento do agente", () => {
    expect(teamPauseReason({ requestedHuman: true }, flags)).toBe("cliente");
    expect(teamPauseReason({ pauseReason: "regra_equipe" }, flags)).toBe("regra_equipe");
    expect(teamPauseReason({ pauseReason: "coordenacao" }, flags)).toBe("coordenacao");
    expect(teamPauseReason({}, flags)).toBe("sin_respuesta");
    expect(teamPauseReason({}, { ...flags, modelHandoff: true })).toBe("modelo");
    expect(teamPauseReason({}, { ...flags, modelHandoff: true, documentReview: true })).toBe("revisao_documental");
    expect(teamPauseReason({}, { ...flags, audioUnavailable: true })).toBe("audio_indisponivel");
    expect(teamPauseReason({}, { ...flags, overBudget: true })).toBe("limite_orcamento");
    expect(teamPauseReason({}, { ...flags, limited: true })).toBe("limite_atendimentos");
  });
  it.each(TEAM_PAUSE_CODES)("exibe %s e preserva a política de reativação", reason => {
    expect(HANDOFF_LABEL[reason]).toBeTruthy();
    expect(textoTraspaso(reason)).not.toMatch(/cliente solicitou/);
    expect(textoTraspaso(reason)).not.toBe("A IA foi pausada");
    const paused = {
      handoffAt: new Date(0), handoffReason: reason, isTest: false,
      lastTeamOutAt: null, aiPausedUntil: null, aiEnabled: false,
    };
    const now = new Date(25 * 3600000);
    expect(decidirVuelta(paused, { now, horas: 24 })?.motivo).toBe("sin_equipo");
    expect(decidirVuelta(paused, { now, horas: null })).toBeNull();
  });
});

const team = configSchema.parse({
  enabled: true, channels: { wa: "auto" },
  agents: [{
    id: "A", name: "Equipe", role: "Suporte", instructions: "",
    knowledge: "", model: "", tone: "", cost: 0, enabled: true, permissions: [],
  }],
  rules: [{
    id: "normal", agent: "A", priority: 1, channel: "", funnel: "", stage: "",
    keywords: "", enabled: true, from: 0, until: 24,
  }],
  links: [{
    id: "H", source: "A", target: "human", mode: "silent",
    keywords: humanKeywords, stage: "",
  }],
});
const scene = { channel: "wa", funnel: "", stage: "", hour: 9, previous: "A" };

it("distingue uma regra comercial do pedido de uma pessoa", () => {
  const rules = { ...team, links: [{ ...team.links[0]!, keywords: "fraude" }] };
  const decision = route(rules, { ...scene, text: "Clonaram meu cartão" }, "link:H");
  expect(decision.pauseReason).toBe("regra_equipe");
  expect(decision.requestedHuman).not.toBe(true);
  expect(decision.link?.id).toBe("H");
});

it.each([
  "Boa tarde. Qual é o assunto?",
  "Como vocês ajudam a organizar as respostas? Nossa loja recebe contatos pelo site.",
  "Respondo conforme a disponibilidade, às vezes em meia hora.",
  "Ainda não temos uma rotina para acompanhar os pedidos",
  "Olá?",
  "Queria agendar um atendimento humano",
  "Não quero falar com uma pessoa real",
  "Se eu pedir para falar com um ser humano, o que acontece?",
  "Não quero ser transferido para um humano.",
  "Não quero falar com humano sobre meu plano.",
  "Não quero, falar com um humano.",
  "Se não conseguir acessar, quero falar com uma pessoa.",
  "Caso falhe, quero falar com um humano.",
  "O cliente disse, quero falar com humano sobre meu plano.",
])("evita transferência sem pedido em %s", text => {
  for (const intent of ["", "human", "link:H"]) {
    const decision = route(team, { ...scene, text }, intent);
    expect(decision.requestedHuman).not.toBe(true);
    expect(decision.agent?.id).toBe("A");
  }
});

it.each([
  "Quero falar com um atendente para amanhã",
  "Não consigo acessar, quero falar com um atendente, para amanhã",
  "Quero ser transferida para uma pessoa pra mais tarde",
  "Pode me passar para uma atendente para a próxima semana?",
])("interpreta como agendamento, sem pausar a conversa em %s", text => {
  expect(humanIntent(text)).toBe("schedule");
  expect(route(team, { ...scene, text }, "human").agent?.id).toBe("A");
});

it.each([
  "Quero ser transferido para um humano",
  "Quero falar com humano sobre meu plano",
  "Não consigo acessar, quero falar com uma pessoa",
  "Não quero falar com um robô, quero falar com um humano",
  "Por gentileza, poderiam me passar para um ser humano?",
  "Queria falar com uma pessoa real, por favor.",
  "Me coloca em contato com alguém da equipe agora.",
  "Quero falar com alguém da sua equipe, por gentileza.",
  "Me passa pro atendente",
  "Tem como eu conversar com um agente humano?",
  "Prefiro ser atendida por uma operadora",
  "Quero falar com um atendente agora, por favor",
])("preserva o pedido direto em %s", text => {
  expect(humanIntent(text)).toBe("request");
  expect(route(team, { ...scene, text }).requestedHuman).toBe(true);
});
