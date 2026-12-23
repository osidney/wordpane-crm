import { beforeEach, expect, it, vi } from "vitest";
import { processApifyJob } from "@/server/prospecting/apify-worker";

const f = vi.hoisted(() => ({
  sql: vi.fn(),
  check: vi.fn(),
  reserve: vi.fn(),
  finish: vi.fn(),
  launch: vi.fn(),
  terms: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => f.sql }));
vi.mock("@/lib/crypto", () => ({ decryptSecret: () => "simulado" }));
vi.mock("@/server/autonomy/gate", () => ({
  checkAutonomy: f.check,
  reserveAutonomy: f.reserve,
  finishAutonomy: f.finish,
}));
vi.mock("@/server/prospecting/apify-client", () => ({
  ApifyHttpError: class extends Error {},
  checkPricing: () => null,
  apifyRequest: f.terms,
  launchRun: f.launch,
  reconcileRun: vi.fn(),
}));
vi.mock("@/server/prospecting/recipient", () => ({
  OutreachError: class extends Error {},
}));
vi.mock("@/server/prospecting/specialist", () => ({ specialistFor: vi.fn() }));
vi.mock("@/server/prospecting/apify", () => ({ scheduleDueSearch: vi.fn() }));
vi.mock("@/server/prospecting/enrichment-worker", () => ({
  processEnrichmentJob: vi.fn(),
}));
vi.mock("@/server/prospecting/research-worker", () => ({
  processResearchJob: vi.fn(),
}));
vi.mock("@/server/prospecting/companies", () => ({ ingestDiscovery: vi.fn() }));
vi.mock("@/server/prospecting/outreach", () => ({ queueProspect: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  f.sql
    .mockResolvedValueOnce([
      {
        id: "fonte",
        search_id: "busca",
        source: "maps",
        organization_id: "empresa",
        owner_id: "administrador",
        status: "queued",
        max_charge_usd: "1",
        spec: {
          query: "clínicas",
          location: "Florianópolis",
          urls: [],
          sources: ["maps"],
          mode: "auto",
          limit: 3,
          cadence: "weekly",
          authorizeMission: true,
          specialist: { id: "ana", revision: 7 },
        },
      },
    ])
    .mockResolvedValue([{ role: "owner", enabled: true }]);
  f.terms.mockResolvedValue({ data: { pricingInfos: [] } });
  f.check.mockResolvedValue({ allowed: true });
  f.reserve.mockResolvedValue({ allowed: true, ticket: "ticket" });
  f.launch.mockResolvedValue({ id: "simulado" });
});
it("revalida a política durante a cobrança e só contabiliza a fonte iniciada", async () => {
  await expect(processApifyJob()).resolves.toBe(true);
  expect(f.reserve).toHaveBeenCalledWith(
    expect.objectContaining({
      org: "empresa",
      area: "prospecting",
      action: "research",
      agent: "ana",
      reference: "fonte",
    }),
  );
  expect(f.launch).toHaveBeenCalledTimes(1);
  expect(f.launch).toHaveBeenCalledWith(
    expect.anything(),
    expect.anything(),
    "simulado",
    "fonte",
    1,
    3,
  );
  expect(f.finish).toHaveBeenCalledWith("ticket", "done");
});
it("não dispara pesquisa se o limite acabar entre a prévia e o lançamento", async () => {
  f.reserve.mockResolvedValue({ allowed: false, reason: "Limite diário" });
  await processApifyJob();
  expect(f.launch).not.toHaveBeenCalled();
  expect(f.finish).not.toHaveBeenCalled();
  expect(f.sql.mock.calls.at(-1)).toContain("Limite diário");
});
it("pausa impede até mesmo a consulta de preços", async () => {
  f.check.mockResolvedValue({ allowed: false, reason: "Pausada" });
  await processApifyJob();
  expect(f.terms).not.toHaveBeenCalled();
  expect(f.launch).not.toHaveBeenCalled();
});
