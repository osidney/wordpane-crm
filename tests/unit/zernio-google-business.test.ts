import { afterEach, expect, it, vi } from "vitest";
import { saveAccount } from "@/server/zernio/inbox-extra";

const save = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", async (original) => ({
  ...await original<typeof import("@/lib/db")>(),
  getDb: () => ({ insert: () => ({ values: (v: unknown) => ({ onConflictDoUpdate: () => save(v) }) }) }),
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }),
}));

const account = { accountId: "perfil", platform: "googlebusiness", name: "@Loja" };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  save.mockClear();
});

it.each([
  [{ success: true, accountId: "perfil", reviews: [] }, 200],
  [{ success: false, reviews: [] }, 422],
  [{ accountId: "outra", reviews: [] }, 422],
  [{}, 422],
] as const)("valida o Perfil da Empresa pelas avaliações %j", async (data, status) => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  const remote = vi.fn().mockResolvedValue(Response.json(data));
  vi.stubGlobal("fetch", remote);
  const result = await saveAccount("org", "fake-token", account);
  expect(remote).toHaveBeenCalledTimes(1);
  expect(remote).toHaveBeenCalledWith(expect.stringContaining("/accounts/perfil/gmb-reviews?"), expect.objectContaining({ method: "GET" }));
  expect(result.status).toBe(status);
  if (status === 200) {
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org", accountId: "perfil", platform: "googlebusiness" }));
  } else {
    expect(save).not.toHaveBeenCalled();
    expect((await result.json()).error.code).toBe("google_business_reviews");
  }
});
