import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import { getBranding } from "@/server/branding";
import { readMediaFile } from "@/server/whatsapp/media";
import { DEFAULT_BRANDING } from "@/lib/branding";
import { logoPng, proposalLogo } from "@/server/proposals/logo";

vi.mock("@/server/branding", () => ({getBranding: vi.fn()}));
vi.mock("@/server/whatsapp/media", () => ({readMediaFile: vi.fn()}));

describe("Marca da proposta", () => {
  it("usa o logotipo oficial da WordPane sem upload", async () => {
    vi.mocked(getBranding).mockResolvedValue(DEFAULT_BRANDING);
    const logo = await proposalLogo("org-1");
    expect(logo.wordmark).toBe(true);
    expect((await sharp(Buffer.from(logo.png!, "base64")).metadata()).width).toBe(512);
  });

  it("carrega o arquivo da organização da proposta e prefere a marca enviada", async () => {
    vi.mocked(getBranding).mockResolvedValue({...DEFAULT_BRANDING, favicon:{version:1,mime:"image/webp"}});
    const bytes = await sharp("public/brand/wordpane/symbol.png").resize(64).webp().toBuffer();
    vi.mocked(readMediaFile).mockResolvedValue(bytes);
    expect((await proposalLogo("org-2")).wordmark).toBeUndefined();
    expect(readMediaFile).toHaveBeenCalledWith("org-2","favicon");
  });

  it("converte os formatos aceitos nas configurações de marca", async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><rect width="30" height="20" fill="green"/></svg>');
    for (const bytes of [svg, await sharp(svg).jpeg().toBuffer(), await sharp(svg).png().toBuffer(),
      await sharp(svg).webp().toBuffer(), await readFile("public/brand/wordpane/favicon.ico")]) {
      expect((await sharp(await logoPng(bytes)).metadata()).format).toBe("png");
    }
  });
});
