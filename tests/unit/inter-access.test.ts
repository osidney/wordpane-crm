import { afterEach, describe, expect, it, vi } from "vitest";
import { requireSession, type SessionContext } from "@/lib/auth/session";
import { interRoute, result } from "@/server/inter/access";
import { interEnabled } from "@/server/inter/flag";

vi.mock("@/lib/auth/session", () => ({
  requireSession: vi.fn(),
  getSessionOrNull: vi.fn(),
  UnauthorizedError: class extends Error {},
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "https://crm.example.org" }),
}));
vi.mock("@/server/inter/flag", () => ({ interEnabled: vi.fn() }));
vi.mock("@/lib/auth/browser-boundary", () => ({
  strictBrowserAuthEnabled: () => false,
}));

const admin: SessionContext = {
  userId: "1",
  organizationId: "a",
  role: "admin",
};
const reader: SessionContext = {
  ...admin,
  role: "member",
  access: {
    memberId: "2",
    confidential: false,
    policy: {
      scope: "all",
      triage: true,
      modules: { finance: "read" },
      actions: [],
    },
  },
};
const handler = vi.fn(async (session: SessionContext) =>
  result({ org: session.organizationId }),
);
const route = interRoute((session, _req: Request) => handler(session));
const read = new Request("https://crm.example.org/api/inter");
const write = (path = "inter", origin = "https://crm.example.org") =>
  new Request("https://crm.example.org/api/" + path, {
    method: "POST",
    headers: { origin },
  });

afterEach(() => vi.clearAllMocks());

describe("Permissões do Banco Inter", () => {
  it("não expõe o módulo desligado nem aceita uma gravação de outro site", async () => {
    vi.mocked(requireSession).mockResolvedValue(admin);
    vi.mocked(interEnabled).mockResolvedValue(false);
    expect((await route(read)).status).toBe(404);
    expect(interEnabled).toHaveBeenCalledWith("a");
    vi.mocked(interEnabled).mockResolvedValue(true);
    expect(
      (await route(write("inter", "https://outra.example.org"))).status,
    ).toBe(403);
    expect(handler).not.toHaveBeenCalled();
  });
  it("preserva a leitura e não libera emissão a um perfil de consulta", async () => {
    vi.mocked(requireSession).mockResolvedValue(reader);
    vi.mocked(interEnabled).mockResolvedValue(true);
    const response = await route(read);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect((await route(write())).status).toBe(403);
    expect(handler).toHaveBeenCalledTimes(1);
  });
  it("o operador financeiro pode emitir, mas não trocar a conta bancária", async () => {
    vi.mocked(requireSession).mockResolvedValue({
      ...reader,
      access: {
        ...reader.access!,
        policy: {
          ...reader.access!.policy!,
          modules: { finance: "operate", settings: "operate" },
        },
      },
    });
    vi.mocked(interEnabled).mockResolvedValue(true);
    expect((await route(write())).status).toBe(200);
    expect((await route(write("settings/inter"))).status).toBe(403);
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
