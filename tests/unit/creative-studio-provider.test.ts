import { afterEach, expect, it, vi } from "vitest";
import sharp from "sharp";
import { artwork } from "@/server/marketing/social-creative-ai";
import { imageModels, compatibleModel } from "@/lib/creative-studio";
import { OPENAI_BASE_URL, OPENROUTER_BASE_URL } from "@/lib/ai/presets";
const mocks = vi.hoisted(() => ({
  resolve: vi.fn(),
  save: vi.fn(),
  media: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.query }));
vi.mock("@/server/marketing/social-creative-assets", () => ({
  storeAsset: mocks.save,
}));
vi.mock("@/server/whatsapp/media", () => ({ readMediaFile: mocks.media }));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({
    name: "Marca",
    accent: "#117755",
    description: "",
  }),
}));
vi.mock("@/lib/ai/provider", () => ({ resolveAiProvider: mocks.resolve }));
vi.mock("@/server/ai/meter", () => ({
  measured: (_: unknown, fn: () => Promise<Buffer>) => fn(),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
it.each(imageModels)(
  "solicita e compõe uma arte de referência usando $label com transporte simulado",
  async ({ id, provider }) => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
    const org = crypto.randomUUID(),
      referenceId = crypto.randomUUID();
    mocks.query
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: referenceId }]);
    const sample = await sharp({
      create: { width: 512, height: 512, channels: 3, background: "#cc7700" },
    })
      .png()
      .toBuffer();
    mocks.media.mockResolvedValue(sample);
    const open = provider === "openai",
      chat = id.startsWith("google/");
    expect(compatibleModel(open ? "openrouter" : "openai", id, "")).toBe(false);
    mocks.resolve.mockResolvedValue({
      ok: true,
      provider: {
        token: "simulado",
        baseUrl: open ? OPENAI_BASE_URL : OPENROUTER_BASE_URL,
      },
    });
    const encoded = sample.toString("base64");
    const fetcher = vi.fn(async (url: string, init: RequestInit) => {
      expect(url).toEqual(
        open
          ? "https://api.openai.com/v1/images/edits"
          : "https://openrouter.ai/api/v1/" +
              (chat ? "chat/completions" : "images"),
      );
      const body = init.body;
      if (body instanceof FormData) {
        expect(body.get("model")).toBe(id);
        expect(body.get("image")).toBeTruthy();
      } else {
        expect(JSON.parse(String(body)).model).toBe(id);
        expect(String(body)).toContain("data:image/jpeg;base64,");
      }
      return Response.json(
        chat
          ? {
              choices: [
                {
                  message: {
                    images: [
                      {
                        image_url: { url: "data:image/png;base64," + encoded },
                      },
                    ],
                  },
                },
              ],
            }
          : { data: [{ b64_json: encoded }] },
      );
    });
    vi.stubGlobal("fetch", fetcher);
    await artwork(org, "Publicidade", "Conheça a marca", true, {
      format: "feed",
      model: id,
      referenceId,
      variation: true,
      style: "tech",
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(mocks.media).toHaveBeenCalledWith(org, "social-" + referenceId);
    expect(mocks.save).toHaveBeenCalledExactlyOnceWith(
      org,
      "Conheça a marca",
      expect.any(Buffer),
    );
    expect(await sharp(mocks.save.mock.calls[0]![2]).metadata()).toMatchObject({
      width: 1080,
      height: 1350,
    });
  },
);
