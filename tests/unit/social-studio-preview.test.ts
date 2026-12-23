import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { it, expect, vi } from "vitest";
import { SocialPreview } from "@/components/marketing/social-studio";
import type { Publication } from "@/server/marketing/social-api";

vi.mock("@/server/marketing/social-actions", () => ({}));
vi.mock("@/server/marketing/social-creative-actions", () => ({}));
vi.mock("@/components/marketing/social-governance", () => ({}));
vi.mock("@/components/marketing/post-automation", () => ({}));
vi.mock("@/components/marketing/post-conversions", () => ({}));

function preview(options: Partial<Publication>) {
  return renderToStaticMarkup(
    createElement(SocialPreview, {
      accounts: [{ platform: "instagram", name: "@cafeteria", id: "abc" }],
      post: {
        media: "https://example.test/arte.jpg",
        caption: "Legenda principal",
        type: "image",
        schedule: null,
        accounts: ["abc"],
        ...options,
      },
    }),
  );
}

it("exibe a legenda da conta no Feed e mantém a navegação do carrossel", () => {
  const body = preview({
    captions: { abc: "Legenda do Instagram" },
    extras: ["https://example.test/b.jpg"],
  });
  expect(body).toContain("@cafeteria");
  expect(body).toContain("Legenda do Instagram");
  expect(body).not.toContain("Legenda principal");
  expect(body).toContain("Próxima imagem");
  expect(body).toContain("Carrossel");
});
it("exibe o enquadramento de Story sem sobrepor texto e ações do feed", () => {
  const body = preview({ story: true });
  expect(body).toContain("Story · 9:16");
  expect(body).toContain('data-story="true"');
  expect(body).not.toContain("lucide-heart");
});
it("recusa URL insegura na prévia", () => {
  const body = preview({ media: "http://example.test/foto.jpg" });
  expect(body).not.toContain("example.test");
  expect(body).toContain("Sua mídia aparecerá aqui");
});
