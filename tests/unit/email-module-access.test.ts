import { beforeEach, expect, it, vi } from "vitest";
import { canUseModule, pageModule, type CrmPolicy } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { blankSpec } from "@/lib/email-marketing/campaign";
import { marketingAccess, marketingPermissions, salesAccess } from "@/server/email-marketing/access";
import { GET, POST } from "@/app/api/email-marketing/route";

const state = vi.hoisted(() => ({
  current: {} as SessionContext,
  installed: vi.fn(async (org: string) => org === "one"),
  db: vi.fn(async () => []),
  save: vi.fn(async () => ({ id: "created" })),
  reports: vi.fn(async () => ({ items: [] })),
  launch: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/lib/api", async (actual) => ({
  ...(await actual<typeof import("@/lib/api")>()),
  withAuth: (handler: (session: SessionContext, req: Request) => Promise<Response>) =>
    (req: Request) => handler(state.current, req),
}));
vi.mock("@/lib/db", () => ({ getSql: () => state.db }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/email-marketing/module", async (original) => ({
  ...(await original<typeof import("@/server/email-marketing/module")>()), emailMarketingEnabled: state.installed,
}));
vi.mock("@/server/email-marketing/sender", async (original) => ({
  ...(await original<typeof import("@/server/email-marketing/sender")>()), mailSettings: async () => ({ enabled: false }),
}));
vi.mock("@/server/email-marketing/audience", () => ({ audienceIndex: async () => ({ lists: [] }) }));
vi.mock("@/server/email-marketing/queue", () => ({ saveDraft: state.save, launch: state.launch }));
vi.mock("@/server/email-marketing/reports", () => ({ reports: state.reports }));
vi.mock("@/server/email-marketing/journey", () => ({ mayManageJourneys: () => false }));

const url = "http://localhost/api/email-marketing";
const id = "61968edc-3030-48d8-b616-b483635718f7";
const spec = blankSpec("Novidades");
function asMember(actions: CrmPolicy["actions"], modules: CrmPolicy["modules"] = {}) {
  state.current = {
    userId: "operator", organizationId: "one", role: "member",
    access: { memberId: "m", confidential: false, policy: {
      scope: "all", triage: true, actions,
      modules: { emailMarketing: "operate", contacts: "operate", ...modules },
    } },
  };
  return state.current;
}
const post = (body: object) => POST(new Request(url, { method: "POST", body: JSON.stringify(body) }));
const launch = { op: "launch", id, revision: 1, spec, date: null, token: "a".repeat(64) };
beforeEach(() => { vi.clearAllMocks(); asMember([]); });

it("não permite acessar e-mail com a autorização de WhatsApp nem o contrário", () => {
  expect(pageModule("/email-marketing")).toBe("emailMarketing");
  const whatsapp = asMember(["launchCampaigns"], { emailMarketing: "none", campaigns: "operate" });
  expect(marketingAccess(whatsapp)).toBe(false);
  const email = asMember(["sendEmailCampaigns"]);
  expect(marketingPermissions(email).send).toBe(true);
  expect(canUseModule(email, "campaigns")).toBe(false);
  expect(marketingPermissions({ ...email, access: { ...email.access!, connectionLimited: true } }).send).toBe(false);
  expect(marketingAccess(asMember(["createEmailCampaigns"], { contacts: "none" }))).toBe(false);
});
it("protege a organização inativa inclusive para o proprietário", async () => {
  state.current = { userId: "owner", role: "owner", organizationId: "two" };
  expect((await GET(new Request(url))).status).toBe(403);
  expect((await post({ op: "save", spec })).status).toBe(403);
  expect(state.db).not.toHaveBeenCalled();
  expect(state.save).not.toHaveBeenCalled();
});
it("distingue criar, editar, lançar e enviar testes de rascunhos salvos", async () => {
  asMember(["createEmailCampaigns"]);
  expect((await post({ op: "save", spec })).status).toBe(200);
  expect((await post({ op: "save", spec, id, revision: 1 })).status).toBe(403);
  expect((await post(launch)).status).toBe(403);
  asMember(["editEmailCampaigns"]);
  expect((await post({ op: "save", spec })).status).toBe(403);
  expect((await post({ op: "save", spec, id, revision: 1 })).status).toBe(200);
  expect((await post({ op: "test", spec, variant: 0 })).status).toBe(403);
  asMember(["sendEmailCampaigns"]);
  expect((await post({ op: "test", spec, variant: 0 })).status).toBe(403);
  expect((await post({ op: "test", spec, variant: 0, id, revision: 9 })).status).toBe(403);
  expect((await post(launch)).status).toBe(200);
  expect(state.launch).toHaveBeenCalledOnce();
  expect(state.save).toHaveBeenCalledTimes(2);
});
it("separa a análise do histórico, a atribuição de vendas e a configuração", async () => {
  expect((await GET(new Request(url))).status).toBe(200);
  expect(state.reports).toHaveBeenCalledWith("one", false, false);
  expect((await GET(new Request(url + "?history=" + id))).status).toBe(403);
  expect((await post({ op: "dns" })).status).toBe(403);
  const reader = asMember(["analyzeEmailCampaigns", "sendEmailCampaigns"], { emailMarketing: "read" });
  expect((await GET(new Request(url + "?history=" + id))).status).toBe(200);
  expect((await post(launch)).status).toBe(403);
  expect(salesAccess(reader)).toBe(false);
  expect(salesAccess(asMember(["analyzeEmailCampaigns"], { results: "read", pipeline: "read" }))).toBe(true);
});
