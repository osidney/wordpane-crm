import {copyAgent, planRemoval} from "@/lib/agent-management";
import { it, expect, describe } from "vitest";
import {
  configSchema,
  route,
  review,
  type Team,
  type Scene,
  type Output,
} from "@/lib/agent-team";
const build = (): Team =>
  configSchema.parse({
    enabled: true,
    channels: { wa: "auto", ig: "copilot", test: "observe", other: "human" },
    agents: ["A", "B"].map((id) => ({
      id,
      name: id,
      role: "Suporte",
      instructions: "",
      knowledge: "",
      model: "",
      tone: "",
      cost: 0,
      enabled: true,
      permissions: ["history"],
    })),
    rules: ["A", "B"].map((agent, i) => ({
      id: agent,
      agent,
      priority: i + 1,
      channel: "",
      funnel: "f",
      stage: "novo",
      keywords: i ? "preço" : "",
      enabled: true,
      from: 9,
      until: 18,
    })),
    links: [
      {
        id: "L",
        source: "A",
        target: "B",
        mode: "review",
        keywords: "proposta, desconto",
        stage: "",
      },
    ],
  });
const scene: Scene = {
  channel: "wa",
  funnel: "f",
  stage: "novo",
  hour: 9,
  text: "Olá",
  previous: "",
};
const out: Output = { action: "none", reply: "Olá", summary: "", detail: "" };
describe("Equipe", () => {
  it.each(["other", "missing"])("bloqueia canal %s", (channel) =>
    expect(
      route(build(), { ...scene, channel }, "link:L").agent,
    ).toBeUndefined(),
  );
  it.each([
    { hour: 18 },
    { hour: 8 },
    { stage: "perdido" },
    { funnel: "outro" },
    { text: "Quero falar com um humano" },
  ])("respeita escopo %j", (patch) =>
    expect(route(build(), { ...scene, ...patch }).agent).toBeUndefined(),
  );
  it("respeita cidades e acentos", () => {
    const t = build();
    t.rules[0]!.city = "São Paulo";
    expect(route(t, { ...scene, city: "sao paulo" }).agent?.id).toBe("A");
    expect(route(t, scene).agent).toBeUndefined();
  });
  it("não permite destino inexistente", () => {
    const t = build();
    t.agents.pop();
    expect(configSchema.safeParse(t).success).toBe(false);
  });
  it("não transfere para agente indisponível", () => {
    const t = build();
    t.agents[1]!.enabled = false;
    expect(route(t, { ...scene, text: "Proposta!" }).agent).toBeUndefined();
  });
  it("uma transferência mesmo com regra inversa", () => {
    const t = build();
    t.links.push({ ...t.links[0]!, id: "M", source: "B", target: "A" });
    const d = route(t, { ...scene, text: "DESCONTO!" });
    expect(d.agent?.id).toBe("B");
    expect(review(d, out)).toBe("pending");
  });
  it("retém o especialista após a passagem", () =>
    expect(route(build(), { ...scene, previous: "B" }).agent?.id).toBe("B"));
  it("não confunde palavras parecidas", () =>
    expect(route(build(), { ...scene, text: "descontos" }).agent?.id).toBe(
      "A",
    ));
  it("avalia intenção sem quebrar o escopo", () => {
    expect(route(build(), scene, "link:L").agent?.id).toBe("B");
    expect(
      route(build(), { ...scene, hour: 20 }, "link:L").agent,
    ).toBeUndefined();
  });
  it("atende de madrugada em horário noturno", () => {
    const t = build();
    Object.assign(t.rules[0]!, { from: 21, until: 6 });
    expect(route(t, { ...scene, hour: 2 }).agent?.id).toBe("A");
  });
  it.each([
    ["wa", "sending"],
    ["ig", "pending"],
    ["test", "observed"],
  ])("respeita o modo %s", (channel, state) =>
    expect(review(route(build(), { ...scene, channel }), out)).toBe(state),
  );
  it("requer revisão para ações", () =>
    expect(review(route(build(), scene), { ...out, action: "billing" })).toBe(
      "pending",
    ));
});
describe("Política por agente", () => {
  it("respeita os dias e as folgas no calendário da empresa", () => {
    const team = build();
    team.agents[0]!.policy = { days: [1], exceptions: ["2026-12-21"] };
    expect(route(team, { ...scene, date: "2026-12-14" }).agent?.id).toBe("A");
    for (const date of [undefined, "2026-12-15", "2026-12-21"])
      expect(route(team, { ...scene, date }).agent).toBeUndefined();
  });
  it("mantém a seleção humana mesmo com pedido explícito", () => {
    const team = build();
    team.links[0] = {
      ...team.links[0]!,
      target: "human",
      members: ["m"],
      keywords: "atendente",
    };
    const d = route(team, { ...scene, text: "quero um atendente" });
    expect(d.link?.members).toEqual(["m"]);
    expect(d.agent).toBeUndefined();
  });
  it("limita a automação ao escopo autorizado e respeita copiloto", () => {
    const team = build(),
      a = team.agents[0]!;
    a.permissions = ["task", "stage", "billing", "discount"];
    a.policy = {
      automatic: ["task", "stage", "billing", "discount"],
      destinations: ["abc"],
    };
    const d = route(team, scene);
    expect(review(d, { ...out, action: "task", detail: "Retornar" })).toBe(
      "sending",
    );
    expect(review(d, { ...out, action: "billing" })).toBe("pending");
    expect(review(d, { ...out, action: "stage", detail: "Fim" })).toBe(
      "pending",
    );
    expect(review(d, { ...out, action: "stage", detail: "abc" })).toBe(
      "sending",
    );
    expect(review(d, { ...out, action: "discount", detail: "Plano" })).toBe(
      "pending",
    );
    expect(
      review(
        { ...d, mode: "copilot" },
        { ...out, action: "task", detail: "Retornar" },
      ),
    ).toBe("pending");
  });
  it("rejeita políticas fora dos limites", () => {
    const team = build();
    for (const policy of [
      { speed: 3 },
      { days: [7] },
      { exceptions: ["2026-02-30"] },
      { automatic: ["human"] },
      { discountPercent: 100 },
      { maxTurns: -1 },
    ]) {
      expect(
        configSchema.safeParse({
          ...team,
          agents: team.agents.map((a) => ({ ...a, policy })),
        }).success,
      ).toBe(false);
    }
  });
});

it("permite reservar atendimento humano por prioridade mesmo com agente anterior", () => {
  const t = build();
  t.rules.unshift({
    ...t.rules[0]!,
    agent: "human",
    id: "vip",
    leadPriority: "alta",
  });
  expect(configSchema.parse(t).rules[0]?.leadPriority).toBe("alta");
  expect(
    route(t, {
      ...scene,
      previous: "A",
      leadPriority: "alta",
      text: "proposta",
    }).agent,
  ).toBeUndefined();
  expect(route(t, scene).agent?.id).toBe("A");
  expect(route(t, { ...scene, leadPriority: "media" }).agent?.id).toBe("A");
});
it("ignora destino humano se as condições não baterem", () => {
  const t = build();
  t.rules.unshift({
    ...t.rules[0]!,
    agent: "human",
    id: "vip",
    keywords: "cancelamento",
  });
  expect(route(t, scene).agent?.id).toBe("A");
  expect(route(t, { ...scene, text: "Cancelamento" }).reason).toContain(
    "equipe por regra",
  );
  expect(route(t, { ...scene, channel: "other" }).agent).toBeUndefined();
});

describe("Gestão da equipe virtual", () => {
  it("duplica com ID e nome próprios, sem autorizar ações automáticas", () => {
    const team = build();
    const a = team.agents[0]!;
    a.policy = { automatic: ["booking"], template: "clara" };
    const copy = copyAgent(team, a);
    expect(copy.id).not.toBe(a.id);
    expect(copy.enabled).toBe(false);
    expect(copy.policy).toEqual({ automatic: [], template: "clara" });
    expect(a.policy.automatic).toEqual(["booking"]);
    team.agents.push(copy);
    expect(copyAgent(team,a).name).not.toBe(copy.name);
    expect(configSchema.safeParse(team).success).toBe(true);
  });

  it("transfere regras e testes sem criar autorreferência nem mudar a versão anterior", () => {
    const team = build();
    team.critical = [{scene:{...scene,previous:"A"},expected:"A"}];
    team.links.push({...team.links[0]!,id:"H",target:"human",members:["A"]});
    const before = structuredClone(team);
    const { next } = planRemoval(team,"A","B");
    expect(team).toEqual(before);
    expect(next.rules.map(r=>r.agent)).toEqual(["B","B"]);
    expect(next.links).toEqual([{...team.links[1],source:"B"}]);
    expect(next.critical).toEqual([{scene:{...scene,previous:"B"},expected:"B"}]);
    expect(configSchema.safeParse(next).success).toBe(true);
  });

  it("preserva o outro ramo e elimina ações no destino humano", () => {
    const team = build();
    team.critical = [{scene,expected:"A"}];
    team.rules[1]!.graph = {entry:"decide",nodes:[
      {id:"decide",type:"condition",field:"keywords",value:"teste",yes:"y",no:"n"},
      {id:"y",type:"target",agent:"A",waitMinutes:10,followup:"Retomar"},
      {id:"n",type:"target",agent:"B"}
    ]};
    team.agents[0]!.permissions.push("followup");
    expect(planRemoval(team,"A","B").errors.length).toBeGreaterThan(0);
    const { next,errors } = planRemoval(team,"A");
    expect(errors).toEqual([]);
    expect(next.rules).toHaveLength(1);
    expect(next.rules[0]!.graph!.nodes.slice(1)).toEqual([
      {id:"y",type:"target",agent:"human"},
      {id:"n",type:"target",agent:"B"}
    ]);
    expect(next.links).toEqual([]);
    expect(next.critical).toEqual([]);
    expect(configSchema.safeParse(next).success).toBe(true);
  });

  it("impede substituto inválido, pausado ou igual e mantém os canais ao remover o último", () => {
    const team = build();
    team.agents[1]!.enabled = false;
    for (const to of ["A","B","C"]) expect(()=>planRemoval(team,"A",to)).toThrow();
    const { next } = planRemoval(planRemoval(team,"A").next,"B");
    expect(next).toEqual({...team,agents:[],rules:[],links:[]});
    expect(route(next,scene).agent).toBeUndefined();
  });
});

describe("Intenção de atendimento humano", () => {
  const withTeam = () => {
    const t = build();
    t.links.push({ ...t.links[0]!, id: "H", target: "human", keywords: "atendente humano,falar com um humano,falar com uma pessoa,fraude" });
    return t;
  };
  it.each([
    "Não quero falar com um humano",
    "Ela disse que queria falar com uma pessoa",
    "Como funciona o atendimento humano?",
    "Posso agendar com alguém da equipe?",
    "Gostaria de falar com um humano amanhã",
    "Se eu disser “quero um atendente”, o que acontece?",
    "Já falei com o atendente humano ontem",
  ])("mantém o atendimento em %s", (text) => {
    for (const intent of ["", "human", "link:H"]) {
      const d = route(withTeam(), { ...scene, text, previous: "A" }, intent);
      expect(d.agent?.id).toBe("A");
      expect(review(d, out)).toBe("sending");
    }
  });
  it.each(["Quero um atendente", "Pode me passar para um humano?", "Prefiro falar com uma pessoa", "Quero agendar. Mas me transfira para um atendente agora"])("encaminha %s", text => {
    expect(route(withTeam(), { ...scene, text }).requestedHuman).toBe(true);
  });
  it("mantém gatilhos independentes de risco", () => {
    expect(route(withTeam(), { ...scene, text: "O atendente humano relatou fraude" }).link?.id).toBe("H");
  });
  it("envia texto sobre mídia em automático e mantém revisão de ações", () => {
    const d = route(build(), scene);
    expect(review(d, out, true)).toBe("sending");
    expect(review(d, { ...out, action: "booking" }, true)).toBe("pending");
    expect(review({ ...d, mode: "copilot" }, out, true)).toBe("pending");
  });
});

it("a preferência de comentário respeita canal, disponibilidade, continuidade e pedidos humanos",()=>{
 const team=build();
 team.channels["ig:1"]="auto";
 team.rules[1]!.keywords="";
 const opening={...scene,channel:"ig:1",instagramAgent:"B"};
 expect(route(team,opening).agent?.id).toBe("B");
 expect(route(team,{...opening,previous:"A"}).agent?.id).toBe("A");
 expect(route(team,{...opening,text:"Quero falar com um atendente"}).requestedHuman).toBe(true);
 expect(route(team,{...opening,channel:"wa"}).agent?.id).toBe("A");
 expect(route(team,{...opening,hour:21}).agent).toBeUndefined();
 team.channels["ig:1"]="human";
 expect(route(team,opening).agent).toBeUndefined();
});
