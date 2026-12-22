import { describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/app/manifest/route";
import { normalizeBranding } from "@/lib/branding";
import { APP_VERSION } from "@/lib/version";
import { getBrandingContext } from "@/server/branding";

vi.mock("@/server/branding", () => ({ getBrandingContext: vi.fn() }));

describe("GET /api/app/manifest", () => {
  it("expõe só a identidade pública e caminhos da própria instalação", async () => {
    vi.mocked(getBrandingContext).mockResolvedValueOnce({
      organizationId: "privado",
      branding: normalizeBranding({
        name: "Empresa B", accent: "#123ABC", portalWelcome: "privado",
        logo: { mime: "image/png", version: 48 },
        favicon: { mime: "image/jpeg", version: 47 },
      }),
    });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      protocol: 1, product: "wordpane-crm", version: APP_VERSION,
      name: "Empresa B", accent: "#123abc", login: "/login",
      icon: "/api/branding/app-icon?size=512&v=u47",
      logo: "/api/branding/favicon?asset=logo&v=48",
    });
  });

  it("acompanha mudanças de marca e evita usar a logo padrão para outro cliente", async () => {
    const load = vi.mocked(getBrandingContext);
    load.mockResolvedValueOnce({ organizationId: "id", branding: normalizeBranding(null) });
    const first = await (await GET()).json();
    expect(first.logo).toBe("/brand/wordpane/logo-light.png");
    load.mockResolvedValueOnce({ organizationId: "id", branding: normalizeBranding({ name: "Minha empresa" }) });
    const second = await (await GET()).json();
    expect(second.logo).toBeNull();
    expect(second.icon).not.toBe(first.icon);
  });

  it("não anuncia uma instalação sem organização ou com erro de leitura", async () => {
    vi.mocked(getBrandingContext)
      .mockResolvedValueOnce({ organizationId: null, branding: normalizeBranding(null) })
      .mockRejectedValueOnce(new Error("segredo"));
    for (let i = 0; i < 2; i++) {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.text()).not.toContain("segredo");
    }
  });
});
