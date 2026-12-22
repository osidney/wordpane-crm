import { describe, expect, it } from "vitest";
import {
  analyzeCustomer,
  type History,
  type Turn,
} from "@/lib/customer-intelligence";
import { customerList, customerReport } from "@/server/intelligence/customer";

const now = Date.parse("2026-12-01T12:00:00Z");
const turn = (
  text: string,
  age = 0,
  direction: Turn["direction"] = "in",
): Turn => ({
  text,
  at: new Date(now - age * 3600000).toISOString(),
  source: "WhatsApp",
  thread: "a",
  chat: true,
  direction,
  transcribed: false,
});
const history: History = {
  now,
  today: "2026-12-01",
  turns: [],
  contracts: [],
  payments: [],
  reviews: [],
  consent: null,
};
const paid = { ...turn("Plano mensal"), state: "received" as const };
describe("Memória comercial", () => {
  it("bloqueia membros antes de consultar a empresa", async () => {
    const member = { organizationId: "a", role: "admin", userId: "b" };
    expect(await customerList(member, "", 0)).toBeNull();
    expect(await customerReport(member, "ct_1")).toBeNull();
  });
  it("diferencia falas do cliente e da equipe, mantendo a fonte e a confiança", () => {
    const client = { ...turn("Prefiro WhatsApp à tarde"), transcribed: true };
    const signals = analyzeCustomer({
      ...history,
      turns: [
        client,
        turn("Quero conhecer o plano"),
        turn("Achei caro"),
        turn("Prefiro e-mail", 0, "out"),
      ],
    });
    expect(signals.facts.map((x) => x.label)).toEqual([
      "Canal preferido",
      "Horário preferido",
      "Preferência",
      "Interesse",
      "Objeção",
    ]);
    expect(signals.facts[0]).toMatchObject({
      evidence: client,
      confidence: "Baixa",
    });
    expect(signals.facts[4]?.confidence).toBe("Média");
  });
  it("não confunde recusa com interesse ou cancelamento", () => {
    const result = analyzeCustomer({
      ...history,
      turns: [turn("Não quero cancelar"), turn("Não quero receber mensagens")],
    });
    expect(result.blocked).toBe(true);
    expect(result.facts.find((f) => f.label === "Interesse")).toBeUndefined();
    expect(result.level).toBe("Histórico insuficiente");
  });
  it("mantém o alerta explícito mesmo em histórico curto", () => {
    const cancel = turn("Não vou renovar");
    const result = analyzeCustomer({ ...history, turns: [cancel] });
    expect(result.thin).toBe(true);
    expect(result.level).toBe("Alto");
    expect(result.reasons[0]?.evidence).toEqual(cancel);
  });
  it("considera retornos pela mesma conversa e promessas de saída afirmativas", () => {
    const pending = turn("Ainda preciso de ajuda", 25);
    const reply = turn("Vou te enviar amanhã", 1, "out");
    const turns = [
      pending,
      turn("Prometo", 0),
      turn("Não garanto o prazo", 27, "out"),
      { ...reply, thread: "b" },
    ];
    const result = analyzeCustomer({ ...history, turns });
    expect(result.audits.map((a) => a.label)).toEqual([
      "Retorno a conferir",
      "Possível promessa",
    ]);
    expect(result.audits[0]?.evidence).toEqual(pending);
    expect(result.audits[1]?.exercise).toContain("prazo");
    expect(
      analyzeCustomer({ ...history, turns: [...turns, reply] }).reasons,
    ).toEqual([]);
  });
  it("sinaliza renovação e atrasos, sem classificar o recebimento como risco", () => {
    const contracts = [{ ...turn("Plano"), active: true, ends: "2026-12-31" }];
    expect(
      analyzeCustomer({ ...history, payments: [paid], contracts }).level,
    ).toBe("Atenção");
    expect(
      analyzeCustomer({
        ...history,
        payments: [{ ...paid, state: "overdue" }],
        contracts,
      }).level,
    ).toBe("Alto");
    expect(analyzeCustomer({ ...history, payments: [paid] }).level).toBe(
      "Sem alerta",
    );
  });
  it("desconsidera nota tratada e inatividade com compromisso previsto", () => {
    const review = { ...turn("Ruim"), reviewed: false, score: 2 };
    const data = {
      ...history,
      payments: [paid],
      turns: [turn("Bom dia", 61 * 24)],
    };
    expect(analyzeCustomer({ ...data, reviews: [review] }).level).toBe("Alto");
    expect(
      analyzeCustomer({
        ...data,
        reviews: [{ ...review, reviewed: true }],
        next: turn("Agenda", -24),
      }).level,
    ).toBe("Sem alerta");
  });
  it("vincula expansão a cliente ativo, sem recusa ou risco", () => {
    const more = turn("Quero contratar mais licenças");
    const data = { ...history, turns: [more], payments: [paid] };
    expect(analyzeCustomer(data).opportunity).toEqual(more);
    expect(analyzeCustomer({ ...data, consent: false }).opportunity).toBeNull();
    expect(
      analyzeCustomer({ ...data, turns: [more, turn("Não me ligue")] })
        .opportunity,
    ).toBeNull();
    expect(analyzeCustomer({ ...data, payments: [] }).opportunity).toBeNull();
    expect(
      analyzeCustomer({ ...data, turns: [turn("Não quero upgrade")] })
        .opportunity,
    ).toBeNull();
  });
});
