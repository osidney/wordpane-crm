import { expect, it, vi, afterEach } from "vitest";
import sharp from "sharp";
import {
  byteRange,
  prepareAsset,
} from "@/server/marketing/social-creative-assets";
import {
  composeArt,
  decodeImage,
  settings,
  generateSocialPost,
} from "@/server/marketing/social-creative-ai";

vi.mock("@/server/branding", () => ({
  getBranding: async () => ({
    name: "Testes",
    description: "Teste",
    accent: "#234567",
  }),
}));
vi.mock("@/lib/db", async (original) => ({
  ...(await original<typeof import("@/lib/db")>()),
  getSql: () => vi.fn(async () => []),
}));
const save = vi.hoisted(() => vi.fn());
vi.mock("@/server/whatsapp/media", () => ({ saveMediaFile: save }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ APP_BASE_URL: "http://127.0.0.1:3220" }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  save.mockClear();
});
it("limita segmentos de vídeo e rejeita intervalos inválidos", () => {
  expect(byteRange("bytes=0-40", 32)).toEqual({ start: 0, end: 31 });
  expect(byteRange("bytes=-10", 32)).toEqual({ start: 22, end: 31 });
  expect(byteRange("bytes=32-", 32)).toBeNull();
  expect(byteRange("bytes=0-1,3-4", 32)).toBeNull();
});
it("recusa HTML e SVG com extensão de imagem", async () => {
  await expect(prepareAsset(Buffer.from("<html>"), false)).rejects.toThrow();
  await expect(
    prepareAsset(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>',
      ),
      false,
    ),
  ).rejects.toThrow();
  await expect(prepareAsset(Buffer.from("<script>"), true)).rejects.toThrow();
});
it("usa bytes das respostas de imagem sem requisitar URLs externas", () => {
  expect(decodeImage({ data: [{ b64_json: "YWJj" }] }, false).toString()).toBe(
    "abc",
  );
  expect(
    decodeImage(
      {
        choices: [
          {
            message: {
              images: [{ image_url: { url: "data:image/png;base64,YWJj" } }],
            },
          },
        ],
      },
      true,
    ).toString(),
  ).toBe("abc");
  expect(() =>
    decodeImage({ data: [{ url: "https://example.com/" }] }, false),
  ).toThrow();
});
it("cria peça quadrada com logo e título em português", async () => {
  const b = settings.parse({
    name: "Loja",
    tone: "",
    rules: "",
    products: "",
    audience: "",
    style: "",
    accent: "#008639",
    logo: true,
    source: "crm",
    imageModel: "",
    textModel: "",
  });
  const photo = await sharp({
    create: { width: 200, height: 200, channels: 3, background: "#fff" },
  })
    .png()
    .toBuffer();
  const logo = await sharp({
    create: { width: 10, height: 10, channels: 3, background: "#f00" },
  })
    .png()
    .toBuffer();
  const jpeg = await composeArt(
    b,
    "Condições especiais • peça já!",
    logo,
    photo,
  );
  expect(await sharp(jpeg).metadata()).toMatchObject({
    width: 1080,
    height: 1080,
    format: "jpeg",
  });
  const [r, g] = await sharp(jpeg)
    .extract({ left: 94, top: 94, width: 1, height: 1 })
    .raw()
    .toBuffer();
  expect(r).toBeGreaterThan(230);
  expect(g).toBeLessThan(30);
});
it("simulador gera arte sem enviar conteúdo ou chamar APIs", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  const remote = vi.fn();
  vi.stubGlobal("fetch", remote);
  const p = await generateSocialPost("org", "local", "Brief", true);
  expect(p.caption).toContain("Brief");
  expect(p.media).toMatch(
    /^http:\/\/127\.0\.0\.1:3220\/api\/marketing\/social-assets\?id=/,
  );
  expect(save).toHaveBeenCalledOnce();
  expect(remote).not.toHaveBeenCalled();
});
