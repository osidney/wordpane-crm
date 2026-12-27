import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  businessLabel,
  businessOrigin,
  businessSchedule,
} from "@/lib/business-agenda";
import {
  conversationBusinesses,
  type ConversationBusiness,
} from "@/lib/business-conversation";
import { matches } from "@/lib/agenda-unified";
import { caseFilters, casesHref } from "@/lib/legal-portfolio";
import { type AgendaEntry } from "@/server/agenda/events";
import { type SessionContext } from "@/lib/auth/session";
import {
  availableBusinessModules,
  conversationBusinessModules,
  conversationBusinessRecords,
} from "@/server/verticals/conversation";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/server/agro/service", () => ({ properties: vi.fn() }));
vi.mock("@/server/access/scope", () => ({ nativeVisibility: vi.fn() }));
vi.mock("@/server/legal/service", () => ({ staffScope: vi.fn() }));
vi.mock("@/server/agency/service", () => ({
  agencyProjectStates: { active: "Em andamento" },
}));
vi.mock("@/server/aesthetics/service", () => ({ appointmentStatuses: {} }));
vi.mock("@/server/gym/service", () => ({ membershipStates: {} }));
vi.mock("@/server/vertical-scheduling/service", () => ({
  appointmentLabels: {},
}));

describe("Negócios na Agenda", () => {
  it.each(Object.keys(conversationBusinesses) as ConversationBusiness[])(
    "reconhece o destino de %s, mesmo com âncora e parâmetros",
    (module) => {
      const { path, name } = conversationBusinesses[module];
      const recordHref = path + "?ref=abc#linha";
      expect(businessOrigin({ recordHref })).toBe(module);
      expect(businessLabel(module)).toBe(name);
      expect(businessSchedule(module)).toBe(
        "/agenda?vista=programacao&modulo=" + module,
      );
      const url = new URL(
        businessSchedule(module, "2027-01-30"),
        "https://crm.invalid",
      );
      expect(url.searchParams.get("data")).toBe("2027-01-30");
      expect(url.searchParams.get("vista")).toBe("dia");
    },
  );
  it.each([
    "https://crm.invalid/agro",
    "/agroteste",
    "/agro/arquivo",
    "//clinicas",
    "/contratos",
    undefined,
  ])("não atribui módulos pela semelhança das rotas %s", (recordHref) => {
    expect(businessOrigin({ recordHref })).toBeUndefined();
  });
  it("preserva a categoria e a origem da cotação sem confundir com proposta comum", () => {
    const e: AgendaEntry = {
      kind: "proposal",
      id: "a",
      name: "Cotação rural",
      description: "",
      day: "2027-04-21",
      time: "",
      status: "Aguardando aceite",
      recordHref: "/propostas?id=a",
      businessModule: "agro",
    };
    expect(matches(e, { modulo: "agro", categoria: "comercial" })).toBe(true);
    expect(matches(e, { modulo: "agency" })).toBe(false);
    expect(
      matches({ ...e, businessModule: undefined }, { modulo: "agro" }),
    ).toBe(false);
    expect(matches(e, { modulo: "agro", situacao: "Fechada" })).toBe(false);
    expect(businessLabel("__proto__")).toBe("");
  });
});

describe("Carteira de advocacia", () => {
  it("mantém fila, busca e etapa ao navegar entre páginas", () => {
    const state = caseFilters({
      fila: "mine",
      busca: "  Silva & Santos  ",
      status: "active",
      pagina: "2",
    });
    const query = new URL(casesHref(state), "https://crm.invalid").searchParams;
    expect(query.get("busca")).toBe("Silva & Santos");
    expect(caseFilters(Object.fromEntries(query))).toEqual(state);
    expect(casesHref({ ...state, page: 1 })).not.toContain("pagina");
  });
  it("ignora filas, etapas e páginas inválidas", () => {
    expect(
      casesHref(
        caseFilters({ status: "constructor", fila: "__proto__", pagina: "-1" }),
      ),
    ).toBe("/advocacia");
    expect(caseFilters({ busca: "x".repeat(180) }).search).toHaveLength(100);
  });
});

describe("Visibilidade do painel", () => {
  const actor = {
    role: "member",
    userId: "user",
    organizationId: "org",
    access: {
      policy: {
        scope: "all",
        triage: true,
        modules: { agency: "read", projects: "operate", clinic: "read" },
      },
    },
  } as unknown as SessionContext;
  beforeEach(() => {
    query
      .mockReset()
      .mockResolvedValue(
        ["clinic", "agency", "projects", "petshop", "contacts", "unknown"].map(
          (module) => ({ module }),
        ),
      );
  });
  it("mantém o catálogo acessível sem mostrar a ficha do paciente", async () => {
    expect(await availableBusinessModules(actor)).toEqual([
      "clinic",
      "agency",
      "projects",
    ]);
    expect(await conversationBusinessModules(actor)).toEqual([
      "agency",
      "projects",
    ]);
  });
  it("não consulta registros quando o módulo solicitado não está disponível", async () => {
    expect(
      await conversationBusinessRecords(actor, "cliente", ["gym"]),
    ).toEqual([]);
    expect(query).toHaveBeenCalledTimes(1);
  });
  it("não duplica o projeto na conta da agência", async () => {
    const project = {
      id: "p",
      account: "a",
      name: "Cliente",
      title: "Conteúdo",
      state: "active",
      due: "2027-04-21",
    };
    query
      .mockResolvedValueOnce([{ module: "agency" }, { module: "projects" }])
      .mockResolvedValue([project]);
    const [account, projects] = await conversationBusinessRecords(
      actor,
      "cliente",
    );
    expect(account?.records).toEqual([
      {
        id: "a",
        title: "Cliente",
        detail: "Conta da agência",
        href: "/agencias?conta=a",
      },
    ]);
    expect(projects?.records[0]?.href).toBe("/projetos?projeto=p");
  });
});
