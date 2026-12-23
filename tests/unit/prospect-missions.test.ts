import { beforeEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { invalidTarget, searchSpec } from "@/server/prospecting/apify-actors";
import {
  needsReview,
  validateResearch,
  verifyMissionActive,
  verifySend,
} from "@/server/prospecting/mission";
import { automaticRecipientProblem } from "@/server/prospecting/auto-permission";

const mocks = vi.hoisted(() => ({
  check: vi.fn(),
  reserve: vi.fn(),
  specialist: vi.fn(),
  sql: vi.fn(),
}));
vi.mock("@/server/autonomy/gate", () => ({
  checkAutonomy: mocks.check,
  reserveAutonomy: mocks.reserve,
}));
vi.mock("@/server/prospecting/specialist", () => ({
  specialistFor: mocks.specialist,
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/server/prospecting/recipient", () => ({
  OutreachError: class extends Error {},
}));

const spec = searchSpec.parse({
  requestId: randomUUID(),
  query: "Clínicas",
  location: "Porto Alegre",
  service: "CRM",
  sources: ["maps", "website"],
  cadence: "weekly",
  mode: "auto",
  limit: 5,
  consent: true,
  authorizeMission: true,
  specialist: { id: "ana", revision: 3, ownerId: "seller", enrichSites: true },
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.check.mockResolvedValue({ allowed: true });
  mocks.reserve.mockResolvedValue({ allowed: true, ticket: "receipt" });
  mocks.sql.mockResolvedValue([{ role: "owner", enabled: true }]);
});
it("exige consentimento separado antes de habilitar missão com envio", async () => {
  expect(invalidTarget(spec)).toBe(false);
  const missing = { ...spec, authorizeMission: undefined };
  expect(invalidTarget(missing)).toBe(true);
  await expect(
    validateResearch("org", "admin", missing, "job"),
  ).rejects.toThrow("revisão humana");
  expect(mocks.check).not.toHaveBeenCalled();
});
it("revalida administrador, política de envio e equipe antes da pesquisa paga sem gastar cota", async () => {
  await validateResearch("org", "admin", spec, "source");
  expect(mocks.specialist).toHaveBeenCalledWith("org", "ana", 3);
  expect(mocks.check).toHaveBeenCalledWith(
    expect.objectContaining({
      org: "org",
      agent: "ana",
      channel: "research",
      reference: "source",
    }),
  );
  expect(mocks.check).toHaveBeenCalledWith(
    expect.objectContaining({ action: "send", channel: "whatsapp" }),
  );
  expect(mocks.reserve).not.toHaveBeenCalled();
  mocks.sql.mockResolvedValueOnce([{ role: "member" }]);
  await expect(
    validateResearch("org", "admin", spec, "source"),
  ).rejects.toThrow("administrador");
  mocks.sql
    .mockResolvedValueOnce([{ role: "admin" }])
    .mockResolvedValueOnce([{ enabled: false }]);
  await expect(
    validateResearch("org", "admin", spec, "source"),
  ).rejects.toThrow("Ative");
});
it("uma troca de versão ou pausa interrompe o disparo", async () => {
  mocks.specialist.mockRejectedValueOnce(new Error("Versão mudou"));
  await expect(verifySend("org", "outreach", "ana", 3, true)).rejects.toThrow(
    "Versão mudou",
  );
  expect(mocks.reserve).not.toHaveBeenCalled();
  mocks.reserve.mockResolvedValueOnce({
    allowed: false,
    reason: "Limite diário",
  });
  await expect(verifySend("org", "outreach", "ana", 3, true)).rejects.toThrow(
    "Limite diário",
  );
  await expect(verifySend("org", "outreach", "ana", 3, true)).resolves.toBe(
    "receipt",
  );
  expect(mocks.reserve).toHaveBeenCalledWith(
    expect.objectContaining({
      area: "prospecting",
      action: "send",
      reference: "outreach",
      agent: "ana",
    }),
  );
  mocks.sql.mockResolvedValueOnce([]);
  await expect(verifyMissionActive("org", "child")).rejects.toThrow(
    "interrompida",
  );
});
it("preserva revisão em caso de dúvida ou evidência insuficiente", () => {
  expect(needsReview([], "high", true)).toContain("evidência");
  for (const fit of ["low", "medium", null])
    expect(needsReview(["site"], fit, true)).toContain("alta aderência");
  expect(needsReview(["site"], "high", true)).toBe("");
  expect(needsReview(["site"], "medium", false)).toBe("");
});
it("interrompe a abordagem diante de recusa de cadência", async () => {
  mocks.sql.mockResolvedValueOnce([{ refused: true }]);
  await expect(
    automaticRecipientProblem(
      mocks.sql as unknown as import("postgres").ISql,
      "org",
      "company",
      "contact",
      "5511999999999",
    ),
  ).resolves.toContain("recusa");
});
