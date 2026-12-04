import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/campaigns/media/route";

const mocks = vi.hoisted(() => ({
  enabled: vi.fn(), session: vi.fn(), save: vi.fn(), remove: vi.fn(), insert: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session, UnauthorizedError: class extends Error {} }));
vi.mock("@/server/campaigns/service", () => ({ enabled: mocks.enabled }));
vi.mock("@/server/whatsapp/media", () => ({ saveMediaFile: mocks.save, deleteMediaFile: mocks.remove }));
vi.mock("@/lib/db", () => ({ getDb: () => ({ insert: () => ({ values: mocks.insert }) }), schema: { mediaAsset: {} } }));

const base = "https://crm.example";
const upload = (body: string, name: string, origin = base) => POST(new Request(
  base + "/api/campaigns/media?name=" + encodeURIComponent(name),
  { method: "POST", headers: { origin, "content-type": "application/pdf" }, body }
));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_BASE_URL", base);
  mocks.session.mockResolvedValue({ role: "owner", organizationId: "org" });
  mocks.enabled.mockResolvedValue(true);
  mocks.save.mockResolvedValue("org/asset");
});
describe("Upload de campanhas", () => {
  it("armazena o PDF na organização da sessão", async () => {
    const response = await upload("%PDF-1.5\n", "oferta.pdf");
    expect(response.status).toBe(200);
    const { assetId } = await response.json();
    expect(mocks.insert).toHaveBeenCalledWith(expect.objectContaining({
      id: assetId, organizationId: "org", mimeType: "application/pdf",
      kind: "document", fileName: "oferta.pdf", payload: { source: "campaign-upload" },
    }));
  });
  it("bloqueia formato disfarçado e origem externa", async () => {
    expect((await upload("<html></html>", "oferta.pdf")).status).toBe(422);
    expect((await upload("%PDF-1.5", "oferta.pdf", "https://externo.example")).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("exige permissão administrativa e módulo ativo", async () => {
    mocks.session.mockResolvedValue({ role: "member", organizationId: "org" });
    expect((await upload("%PDF-1.5", "oferta.pdf")).status).toBe(403);
    mocks.session.mockResolvedValue({ role: "owner", organizationId: "org" });
    mocks.enabled.mockResolvedValue(false);
    expect((await upload("%PDF-1.5", "oferta.pdf")).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
