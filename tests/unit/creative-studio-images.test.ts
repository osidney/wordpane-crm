import { it, expect, vi } from "vitest";
import sharp from "sharp";
import {
  artwork,
  composeArt,
  imageRequest,
  settings,
} from "@/server/marketing/social-creative-ai";
import { formats } from "@/lib/creative-studio";
import { prepareAsset } from "@/server/marketing/social-creative-assets";

const sql = vi.hoisted(() => vi.fn(async () => []));
const media = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/server/whatsapp/media", () => ({ readMediaFile: media }));
vi.mock("@/server/branding", () => ({
  getBranding: async () => ({
    name: "Marca",
    description: "Arte",
    accent: "#008639",
  }),
}));
const brand = settings.parse({
  name: "Marca",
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
it.each(formats)("compõe e armazena $label nas dimensões reais", async (f) => {
  const img = await composeArt(
    brand,
    "Imagem de demonstração para publicação no feed com título comprido e acentuação",
    undefined,
    undefined,
    { format: f.id, style: f.id === "square" ? "minimal" : "tech", slide: 3 },
  );
  expect(await sharp(await prepareAsset(img, false)).metadata()).toMatchObject({
    format: "jpeg",
    width: f.width,
    height: f.height,
  });
});
it("usa edições multipart na OpenAI apenas com referência", () => {
  const opts = { format: "story" } as const;
  const plain = imageRequest("gpt-image-2.6-sunburst", false, "teste", opts);
  expect(plain.path).toBe("/images/generations");
  expect(JSON.parse(String(plain.body))).toMatchObject({ size: "1024x1536" });
  const edit = imageRequest(
    "gpt-image-2.6-sunburst",
    false,
    "teste",
    opts,
    Buffer.from("JPG"),
  );
  expect(edit.path).toBe("/images/edits");
  expect((edit.body as FormData).get("image")).toMatchObject({
    type: "image/jpeg",
  });
});
it("preserva o chat multimodal e usa Images API para FLUX", () => {
  const flux = imageRequest(
    "black-forest-labs/flux-3-1-image",
    true,
    "teste",
    { format: "feed" },
    Buffer.from("JPG"),
  );
  expect(flux.path).toBe("/images");
  expect(JSON.parse(String(flux.body))).toMatchObject({
    aspect_ratio: "4:5",
    input_references: [{ image_url: { url: "data:image/jpeg;base64,SlBH" } }],
  });
  const gemini = imageRequest("google/gemini-2.5-flash-image", true, "teste", {
    format: "linkedin",
  });
  expect(gemini.path).toBe("/chat/completions");
  expect(JSON.parse(String(gemini.body))).toMatchObject({
    image_config: { aspect_ratio: "16:9" },
    modalities: ["image", "text"],
  });
});
it("recusa referência indisponível na organização antes de acessar mídia", async () => {
  const referenceId = crypto.randomUUID();
  await expect(
    artwork("org", "teste", "Título", true, { referenceId }),
  ).rejects.toThrow("referência");
  expect(sql).toHaveBeenLastCalledWith(expect.anything(), "org", referenceId);
  expect(media).not.toHaveBeenCalled();
});
