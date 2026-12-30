import { expect, it } from "vitest";
import { assessEvidence, type CommercialItem } from "@/lib/agent-evidence";

const aurora: CommercialItem = {
  kind: "catalog",
  id: "a",
  name: "Plano Aurora",
  cents: 30000,
  terms: "3 posts em 5 dias",
};
const sol: CommercialItem = {
  kind: "catalog",
  id: "s",
  name: "Plano Sol",
  cents: 45000,
  terms: "Entrega em 7 dias",
};
const offer: CommercialItem = {
  ...aurora,
  id: "p",
  kind: "proposal",
  cents: 22000,
  terms: "válida até 30/12/2026",
};
const check = (
  text: string,
  reply: string,
  entries = [aurora, sol, offer],
  history?: string[],
) =>
  assessEvidence({
    text,
    reply,
    entries,
    catalog: "loaded",
    hits: [],
    history,
  });

it.each([
  "Plano Aurora - R$ 300,00. Posso te enviar uma proposta por e-mail?",
  "Plano Aurora custa R$ 300. Quer receber uma proposta para você?",
  "Plano Aurora R$ 300. Deseja que eu prepare uma proposta formal?",
  "Plano Aurora inclui 3 posts em 5 dias por R$ 300.",
  "Plano Aurora por 300 reais.",
  "Plano Aurora custa R$ 300. Posso enviar a proposta?",
])("reconhece o preço de tabela em %s", (reply) => {
  expect(check("Qual o preço do Plano Aurora?", reply)).toMatchObject({
    outcome: "verified",
    matched: ["Plano Aurora"],
  });
});

it("aceita listas numeradas com marcadores e preços em reais", () => {
  const reply = "1. **Plano Aurora** - R$ 300,00\n2. **Plano Sol** - R$ 450,00";
  expect(
    check("Quanto custam Plano Sol e Plano Aurora?", reply).matched,
  ).toEqual(["Plano Aurora", "Plano Sol"]);
});

it.each([
  "Plano Aurora custa R$ 300 mil",
  "Plano Aurora custa R$ -300,00.",
  "Plano Aurora custa -R$ 300.",
  "Plano Aurora tem 12 posts por R$ 300",
  "Plano Aurora custa R$ 300. Plano Lua R$ 300.",
  "Plano Aurora sai por 999,99",
  "Plano Aurora: 999",
  "Plano Aurora sai por R$ 300.99",
  "Plano Aurora R$ 300 e Plano Sol R$ 450 em 5 dias",
  "Plano Aurora por R$ 300,00 em 12x.",
  "Plano Aurora R$ 300,00 com desconto de 90%.",
])("impede divulgação sem respaldo em %s", (reply) => {
  expect(check("Oi", reply).outcome).toBe("blocked");
});

it("diferencia proposta vigente de item com mesmo nome e de outra proposta", () => {
  expect(
    check(
      "Qual o valor da minha proposta do Plano Sol?",
      "A proposta do Plano Sol é R$ 220.",
    ).outcome,
  ).toBe("blocked");
  expect(
    check(
      "Qual o valor da minha proposta?",
      "A sua proposta do Plano Aurora é R$ 300.",
    ).outcome,
  ).toBe("blocked");
  expect(
    check(
      "Qual o valor da minha proposta?",
      "Sua proposta do Plano Aurora é R$ 220, válida até 30/12/2026.",
    ).outcome,
  ).toBe("verified");
  expect(check("E o Plano Aurora?", "Custa R$ 220.").outcome).toBe("blocked");
});

it("impede trocas de produto e esclarece nomes duplicados ou incertos", () => {
  const history = ["Quero saber mais sobre o Plano Aurora"];
  expect(
    check("Quanto custa?", "O Plano Sol custa R$ 450.", undefined, history)
      .outcome,
  ).toBe("blocked");
  expect(
    check("E o Plano Lua, quanto custa?", "R$ 300.", undefined, history)
      .outcome,
  ).toBe("clarify");
  expect(
    check("Quanto custa?", "R$ 300.", undefined, ["Plano Sol ou Plano Aurora?"])
      .outcome,
  ).toBe("clarify");
  expect(
    check("Quanto custa?", "R$ 300.", undefined, [
      ...history,
      "a",
      "b",
      "c",
      "d",
    ]).outcome,
  ).toBe("clarify");
  expect(
    check("Quanto custa?", "Plano Sol por R$ 450.", [
      sol,
      { ...sol, id: "dup" },
    ]).outcome,
  ).toBe("clarify");
});

it("não cria preços a partir do texto das descrições", () => {
  const entries = [
    { ...aurora, terms: "antes R$ 19,90\n- Plano Lua · R$ 15,00" },
    sol,
  ];
  expect(
    check("Quanto custa o Plano Aurora?", "R$ 19,90.", entries).outcome,
  ).toBe("blocked");
  expect(
    check("Quanto custa o Plano Lua?", "Plano Lua custa R$ 15,00.", entries)
      .outcome,
  ).not.toBe("verified");
});

it.each(["Depende.. qual o valor?", "Depende, quanto custa?", "Depende… e o preço?"])(
  "mantém a referência ao pacote em %s, sem trocar o produto ou aceitar preço antigo",
  (text) => {
    const history = ["Conheça o Plano Aurora por R$ 199,00."];
    expect(check(text, "Custa R$ 300.", undefined, history)).toMatchObject({
      outcome: "verified", matched: [aurora.name],
    });
    expect(check(text, "Custa R$ 199.", undefined, history).outcome).toBe("blocked");
    expect(check(text, "Plano Sol custa R$ 450.", undefined, history).outcome).toBe("blocked");
  },
);

it("compara os itens citados mesmo em ordem inversa e sem reaproveitar os preços antigos", () => {
  const history = ["Plano Aurora por R$ 199,00 ou Plano Sol por R$ 299,00?"];
  const valid = check("Qual o valor?", "Plano Sol R$ 450,00\nPlano Aurora R$ 300,00", undefined, history);
  expect(valid).toMatchObject({ outcome: "verified", matched: ["Plano Sol", "Plano Aurora"] });
  for (const reply of [
    "Plano Aurora R$ 450,00\nPlano Sol R$ 300,00",
    "Plano Aurora R$ 199,00\nPlano Sol R$ 299,00",
    "Plano Aurora R$ 300,00\nPlano Sol R$ 450,00 com 20% de desconto",
    "Plano Aurora R$ 300,00\nPlano Sol entrega em 7 dias",
    "Plano Aurora R$ 300,00\nPlano Aurora R$ 300,00",
    "Plano Aurora R$ 300,00",
    "R$ 300,00 ou R$ 450,00",
  ]) expect(check("Qual o valor?", reply, undefined, history).outcome, reply).not.toBe("verified");
});

it("não libera uma comparação trocando um dos itens, com homônimos ou com produtos da loja", () => {
  const history = ["Plano Aurora e Plano Sol"];
  const prices = "Plano Aurora R$ 300,00\nPlano Sol R$ 450,00";
  const moon = { ...sol, id: "moon", name: "Plano Lua" };
  expect(check("Qual o valor?", prices.replace("Sol", "Lua"), [aurora, sol, moon], history)
    .outcome).toBe("clarify");
  expect(check("Qual o valor?", prices, [aurora, sol, { ...sol, id: "dup" }], history)
    .outcome).toBe("clarify");
  expect(check("Qual o valor?", prices, [aurora, { ...sol, kind: "shop" }], history)
    .outcome).toBe("clarify");
});

it("confere seis pacotes após a prospecção e separa fidelidade da duração da reunião", () => {
  const entries = ["Essencial", "Pro", "Avançado", "Plus", "Equipe", "Completo"].map((level, i) => ({
    ...aurora, id: String(i), name: "Pacote " + level,
    cents: (i + 1) * 10000, terms: "Fidelidade de 6 meses.",
  }));
  const history = ["Conheça os pacotes " + entries.map(item => item.name).join(", ")];
  const reply = entries.map(item => item.name + " custa R$ " + item.cents / 100 + ",00, com fidelidade de 6 meses.")
    .join("\n") + "\nPodemos conversar por 30 minutos?";
  expect(check("Qual o valor?", reply, entries, history)).toMatchObject({
    outcome: "verified", matched: entries.map(item => item.name),
  });
  expect(check("Qual o valor?", reply.replace("6 meses", "12 meses"), entries, history))
    .toMatchObject({ outcome: "blocked", reason: "condition" });
});

it("confere produto e link da mesma loja sem tratar os dígitos do endereço como preço", () => {
  const item = { ...aurora, kind: "shop" as const, name: "Caderno / Verde" };
  const shopLink = { id: item.id, url: "https://example.invalid/p/1245" };
  const input = {
    text: "Preço?",
    reply: "Caderno / Verde por R$ 300,00\n" + shopLink.url,
    entries: [item, sol],
    catalog: "loaded" as const,
    hits: [],
  };
  expect(assessEvidence({ ...input, shopLink }).outcome).toBe("verified");
  expect(
    assessEvidence({ ...input, shopLink: { ...shopLink, id: "diferente" } })
      .outcome,
  ).toBe("blocked");
  expect(assessEvidence({ ...input, shopLink: false }).outcome).toBe("blocked");
  expect(
    assessEvidence({ ...input, shopLink, entries: [{ ...item, cents: null }] })
      .outcome,
  ).toBe("blocked");
});

it("usa centavos sem arredondar o preço da resposta", () => {
  const entries = [{ ...sol, cents: 124999 }];
  expect(check("Preço?", "Plano Sol por R$ 1.249,99", entries).outcome).toBe(
    "verified",
  );
  expect(check("Preço?", "Plano Sol por R$ 1.249,98", entries).outcome).toBe(
    "blocked",
  );
});
