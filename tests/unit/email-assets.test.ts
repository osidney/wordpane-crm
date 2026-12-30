import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PUT } from "@/app/api/email-marketing/assets/route";

const mocks = vi.hoisted(() => ({
  access: vi.fn(() => true),
  origin: vi.fn(() => true),
  rate: vi.fn(() => ({ allowed: true })),
  read: vi.fn(),
  save: vi.fn(),
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (handler: (session: { organizationId: string }, req: Request) => Promise<Response>) => (req: Request) =>
      handler({ organizationId: "org" }, req),
  apiError: (status: number) => new Response(null, { status }),
}));
vi.mock("@/lib/db", () => ({ getSql: vi.fn() }));
vi.mock("@/lib/env", () => ({ getEnv: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: mocks.rate }));
vi.mock("@/server/email-marketing/access", () => ({ marketingPermissions: () => ({ create: mocks.access() }) }));
vi.mock("@/server/email-marketing/module", () => ({ emailMarketingEnabled: async () => true }));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: mocks.origin }));
vi.mock("@/server/branding", () => ({ getBrandingContext: async () => ({ organizationId: "org" }) }));
vi.mock("@/server/whatsapp/media", () => ({ saveMediaFile: mocks.save, readMediaFile: mocks.read }));
const url = "http://127.0.0.1:3220/api/email-marketing/assets";
const send = (body: Buffer, type = "image/png", length = body.length) =>
  PUT(
    new Request(url, {
      body: new Uint8Array(body),
      method: "PUT",
      headers: { "Content-Type": type, "Content-Length": String(length) },
    }),
  );

describe("Artes de marketing", () => {
  beforeEach(() => vi.clearAllMocks());

  it("recodifica a imagem e serve somente a chave de arte criada na organização", async () => {
    const png = await sharp({ create: { width: 3, height: 6, channels: 4, background: "#225566" } })
      .png()
      .withMetadata()
      .toBuffer();
    const result = await send(png);
    expect(result.status).toBe(200);
    const { src } = await result.json();
    const id = new URL(src, url).searchParams.get("id");
    expect(id).toMatch(/^[\da-f-]{14}4[\da-f-]{21}$/);
    expect(mocks.save).toHaveBeenCalledWith("org", "email-campaign-" + id, expect.any(Buffer), "image/jpeg");
    const stored = mocks.save.mock.calls[0]![2];
    const meta = await sharp(stored).metadata();
    expect(meta.format).toBe("jpeg");
    expect(meta.exif).toBeUndefined();
    mocks.read.mockResolvedValueOnce(stored);
    const response = await GET(new Request(new URL(src, url)));
    expect(mocks.read).toHaveBeenCalledWith("org", "email-campaign-" + id);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(stored);
  });
  it("impede acesso a chaves de outras mídias e trata arte ausente", async () => {
    for (const id of ["social-123", "../../private", "", "crm"]) {
      expect((await GET(new Request(url + "?id=" + id))).status).toBe(404);
    }
    expect(mocks.read).not.toHaveBeenCalled();
    mocks.read.mockRejectedValueOnce(Error("não encontrada"));
    expect((await GET(new Request(url + "?id=2c7d5313-69c9-4f0d-9258-32b000000000"))).status).toBe(404);
  });
  it("valida origem, permissão, abuso, tipo e tamanho antes de armazenar", async () => {
    const data = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="2" height="3"></svg>');
    mocks.origin.mockReturnValueOnce(false);
    expect((await send(data)).status).toBe(403);
    mocks.access.mockReturnValueOnce(false);
    expect((await send(data)).status).toBe(403);
    mocks.rate.mockReturnValueOnce({ allowed: false });
    expect((await send(data)).status).toBe(429);
    expect((await send(data, "image/svg+xml")).status).toBe(415);
    expect((await send(data, "image/png", 6 * 1024 * 1024)).status).toBe(413);
    expect((await send(data, "image/png", 5)).status).toBe(422);
    expect((await send(data)).status).toBe(422);
    expect(mocks.save).not.toHaveBeenCalled();
  });
});
