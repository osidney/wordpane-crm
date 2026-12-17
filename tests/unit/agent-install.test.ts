import { describe, it, expect } from "vitest";
import { templates } from "@/lib/agent-catalog";
import {
  installTemplates,
  assess,
  packs,
  type Bindings,
} from "@/lib/agent-install";
import { empty, route, type Team, type Directory } from "@/lib/agent-team";

const options: Directory = {
  members: [{ id: "m", name: "Maria" }],
  channels: [
    { id: "wa", name: "WhatsApp" },
    { id: "ig", name: "Instagram · indisponível" },
  ],
  stages: [{ funnel: "f", kind: "open", id: "s", name: "Novo" }],
  funnels: [{ id: "f", name: "Vendas" }],
};
const binding: Bindings = {
  channel: "test",
  member: "m",
  company: "Exemplo",
  funnel: "",
  stage: "",
  mode: "review",
};
const scene = {
  channel: "test",
  previous: "",
  funnel: "",
  stage: "",
  hour: 10,
  text: "Olá!",
};
const get = (slug: string) => templates.find((t) => t.slug === slug)!;
const test = (draft: Team) => ({
  ...draft,
  enabled: true,
  channels: { ...draft.channels, test: "auto" as const },
});
describe("Instalação local de modelos", () => {
  it("cria equipes independentes com nomes e vínculos próprios no rascunho", () => {
    expect(packs).toHaveLength(31);
    const pack = packs[0]!;
    const selected = pack.slugs.map(get);
    const first = installTemplates(empty, selected, options, binding);
    const second = installTemplates(first.draft, selected, options, binding);
    const [a,b] = second.draft.groups!;
    expect(a!.name).toBe(pack.name);
    expect(b!.name).toBe(pack.name + " 2");
    expect(b!.id).not.toBe(a!.id);
    expect(b!.ruleIds).toEqual(second.rules.map(r=>r.id));
    expect(b!.linkIds).toEqual(second.links.map(l=>l.id));
    expect(b!.agents).toEqual(second.agents.map(v=>v.id));
    expect(first.draft.groups).toHaveLength(1);
    expect(() => installTemplates({...first.draft, groups: Array(40).fill(a)},selected,options,binding)).toThrow("40 equipes");
  });
  it.each(packs)("instala e encaminha a equipe $name", ({ slugs }) => {
    const selection = slugs.map(get);
    const { draft, agents, issues } = installTemplates(
      empty,
      selection,
      options,
      binding,
    );
    expect(draft.enabled).toBe(false);
    expect(draft.channels).toEqual({});
    expect(issues).toEqual([]);
    const simulation = test(draft);
    expect(route(simulation, scene).agent?.id).toBe(agents[0]!.id);
    for (const [i, a] of agents.entries()) {
      expect(a.policy?.template).toBe(slugs[i]);
      expect(a.knowledge).toContain("Exemplo");
      expect(a.policy?.automatic).toEqual([]);
      const previous = a.id;
      const human = route(simulation, {
        ...scene,
        previous,
        text: "quero um atendente",
      });
      expect(human.requestedHuman).toBe(true);
      expect(human.link?.members).toEqual(["m"]);
      for (const [j, t] of selection.entries()) {
        if (i === j) continue;
        for (const text of t.keywords.split(",")) {
          const chosen = route(simulation, { ...scene, previous, text });
          expect(
            chosen.agent?.id,
            a.name + " → " + t.agent.name + " · " + text,
          ).toBe(agents[j]!.id);
          expect(chosen.link?.mode).toBe("review");
        }
      }
    }
  });
  it("coordena desenvolvimento comercial sem liberar envios ou cobrança", () => {
    const { slugs } = packs.find((p) => p.name === "Desenvolvimento comercial")!;
    expect(slugs).toHaveLength(9);
    const { draft, agents, links } = installTemplates(empty, slugs.map(get), options, binding);
    expect(agents.filter((a) => a.permissions.includes("qualify")).map((a) => a.policy?.template))
      .toEqual(["helenacomercial", "lucascomercial", "caiocomercial"]);
    expect(agents.some((a) => a.permissions.includes("billing") || a.permissions.includes("discount"))).toBe(false);
    expect(links.every((l) => l.mode === "review")).toBe(true);
    expect(links.filter((l) => l.target === "human")).toHaveLength(9);
    expect(draft.enabled).toBe(false);

    const simulation = test(draft);
    let previous = "";
    for (const [text, template] of [
      ["Olá!", "atlascomercial"],
      ["Por que me chamou?", "lucascomercial"],
      ["Tenho interesse", "caiocomercial"],
      ["Quanto custa?", "marinacomercial"],
      ["Gostaria de marcar reunião", "claracomercial"],
    ] as const) {
      const choice = route(simulation, { ...scene, text, previous });
      expect(choice.agent?.policy?.template).toBe(template);
      if (previous) expect(choice.link?.mode).toBe("review");
      previous = choice.agent!.id;
    }
    const human = route(simulation, { ...scene, previous, text: "Quero um atendente para marcar reunião" });
    expect(human.requestedHuman).toBe(true);
    expect(human.link?.members).toEqual(["m"]);
  });

  it("mantém o canal humano, rejeita vínculos inválidos e restringe o atendimento ao funil", () => {
    const source = {
      ...empty,
      enabled: true,
      channels: { wa: "human" as const },
    };
    const scope = { ...binding, channel: "wa", funnel: "f", stage: "s" };
    const selected = [get("clara")];
    const { draft } = installTemplates(source, selected, options, scope);
    expect(draft.channels.wa).toBe("human");
    expect(draft.rules[0]?.enabled).toBe(false);
    for (const p of [
      { stage: "z" },
      { funnel: "z" },
      { channel: "ig" },
      { member: "z" },
      { channel: "" },
    ]) {
      expect(() =>
        installTemplates(source, selected, options, { ...scope, ...p }),
      ).toThrow();
    }
    const active = installTemplates(
      { ...source, channels: { wa: "copilot" } },
      selected,
      options,
      scope,
    ).draft;
    const msg = {
      ...scene,
      ...scope,
      text: selected[0]!.keywords.split(",")[0]!,
    };
    expect(route(active, msg).agent?.name).toBe("Clara");
    expect(route(active, { ...msg, stage: "s2" }).agent).toBeUndefined();
    expect(route(active, { ...msg, channel: "test" }).agent).toBeUndefined();
  });
  it("prioriza uma regra específica apenas por escolha explícita sem renumerar as anteriores", () => {
    const base = installTemplates(empty, [get("sofia")], options, {
      ...binding,
      general: true,
    }).draft;
    const before = structuredClone(base);
    const caio = [get("caio")];
    const question = { ...scene, text: "Quanto custa?" };
    const second = installTemplates(base, caio, options, binding);
    expect(second.issues.length).toBeGreaterThan(0);
    expect(route(test(second.draft), question).agent?.name).toBe("Sofia");
    const next = installTemplates(base, caio, options, {
      ...binding,
      beforeGeneral: true,
    });
    expect(next.draft.rules.at(-1)).toEqual(before.rules[0]);
    expect(route(test(next.draft), question).agent?.name).toBe("Caio");
    expect(route(test(next.draft), scene).agent?.name).toBe("Sofia");
    expect(base).toEqual(before);
  });
  it("combina perfis avulsos, cria identidades distintas e impede ultrapassar limites", () => {
    const first = installTemplates(empty, [get("lia")], options, binding).draft;
    const second = installTemplates(
      first,
      [get("caio")],
      options,
      binding,
    ).draft;
    expect(
      route(test(second), { ...scene, text: "Quanto custa?" }).agent?.name,
    ).toBe("Caio");
    expect(
      route(test(second), { ...scene, text: "Como funciona?" }).agent?.name,
    ).toBe("Lia");
    const next = installTemplates(second, [get("lia")], options, binding);
    expect(next.agents[0]?.name).toBe("Lia 2");
    expect(next.agents[0]?.id).not.toBe(first.agents[0]?.id);
    expect(() =>
      installTemplates(
        { ...first, agents: Array(40).fill(first.agents[0]) },
        [get("lia")],
        options,
        binding,
      ),
    ).toThrow(/40 agentes/);
  });
  it("indica carências relevantes sem simular prontidão", () => {
    const checks = assess([get("clara")], {
      company: "",
      ai: false,
      calendar: false,
      google: false,
      finance: false,
      catalog: 0,
      knowledge: 0,
      days: 7,
      notice: 48,
    });
    expect(checks.filter((c) => !c.ready).map((c) => c.label)).toEqual(
      expect.arrayContaining(["Agenda", "Google Agenda", "Provedor de IA"]),
    );
    expect(checks.find((c) => c.label === "Financeiro")).toBeUndefined();
  });
  it("combina os vinte modelos avulsos no mesmo canal de teste", () => {
    const draft = templates
      .slice(0, 20)
      .reduce(
        (old, t) => installTemplates(old, [t], options, binding).draft,
        empty,
      );
    const simulation = test(draft);
    expect(draft.agents).toHaveLength(20);
    for (const t of templates.slice(0, 20))
      for (const text of t.keywords.split(",")) {
        expect(route(simulation, { ...scene, text }).agent?.name, text).toBe(
          t.agent.name,
        );
      }
  });
});
