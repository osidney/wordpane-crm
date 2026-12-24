import { expect, it, vi, afterEach } from "vitest";
import { z } from "zod";
import {
  routeFrom,
  baseFor,
  readCenter,
  saveCenter,
  type Config,
} from "@/server/ai/center";
import { nativeChat, geminiArt } from "@/lib/ai/native";
import { chatJson } from "@/lib/ai";
import { chooseModel } from "@/lib/ai/center";
const { query, resolve } = vi.hoisted(() => ({
  query: vi.fn(),
  resolve: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => query }));
vi.mock("@/lib/crypto", () => ({ decryptSecret: (v: string) => v }));
vi.mock("@/lib/ai/provider", () => ({ resolveAiProvider: resolve }));
vi.mock("@/server/ai/credentials", () => ({}));
vi.mock("@/server/ai/meter", () => ({
  BudgetDenied: class extends Error {},
  measured: (_: unknown, fn: (record: () => void) => unknown) => fn(() => {}),
}));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
const cfg = {
  connections: [
    { id: "a", vendor: "anthropic", secret: "A" },
    { id: "b", vendor: "google", secret: "B" },
  ],
  rules: {
    default: { id: "a", model: "default" },
    support: {
      id: "a",
      model: "primary",
      backup: { id: "b", model: "second" },
    },
    "agent:x": { id: "b", model: "special" },
  },
} as unknown as Config;
const turns = [
  { role: "system" as const, content: "JSON" },
  { role: "user" as const, content: "oi" },
];
it("prioriza agente, função e padrão sem atribuir mídias implicitamente", () => {
  expect(routeFrom(cfg, "support", "x")?.model).toBe("special");
  expect(routeFrom(cfg, "support")?.model).toBe("primary");
  expect(routeFrom(cfg, "documents")?.model).toBe("default");
  expect(routeFrom(cfg, "image")).toBeUndefined();
  expect(routeFrom(cfg, "audio")).toBeUndefined();
});
it("isola consultas e rejeita edição concorrente", async () => {
  query
    .mockResolvedValueOnce([{ revision: 1, settings: cfg }])
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([]);
  expect((await readCenter("org-a")).settings).toEqual(cfg);
  expect((await readCenter("org-b")).settings.connections).toEqual([]);
  expect(query.mock.calls.map((x) => x[1])).toEqual(["org-a", "org-b"]);
  await expect(saveCenter("org-a", 1, cfg)).rejects.toThrow("mudou");
});
it("restringe URLs personalizadas", () => {
  vi.stubEnv("AI_CUSTOM_BASE_URLS", "https://ai.example/v1");
  expect(baseFor("custom", "https://ai.example/v1/")).toBe(
    "https://ai.example/v1",
  );
  expect(() => baseFor("custom", "https://ai.example/v11")).toThrow();
});
it("ignora modelos de imagem para texto", () =>
  expect(chooseModel(["flash-image", "sonnet"], "balanced", "")).toBe(
    "sonnet",
  ));
it("traduz Claude e mede tokens", async () => {
  const f = vi
    .fn()
    .mockResolvedValue(
      Response.json({
        content: [{ text: "ok" }],
        usage: { input_tokens: 2, output_tokens: 1 },
      }),
    );
  vi.stubGlobal("fetch", f);
  const res = await nativeChat(
    routeFrom(cfg, "support")!,
    "primary",
    turns,
    new AbortController().signal,
  );
  expect(f.mock.calls[0]![0]).toMatch(/v1\/messages$/);
  expect(JSON.parse(f.mock.calls[0]![1].body).system).toBe("JSON");
  expect(f.mock.calls[0]![1].headers["x-api-key"]).toBe("A");
  expect((await res.json()).usage).toEqual({
    prompt_tokens: 2,
    completion_tokens: 1,
  });
});
it("usa a credencial da reserva após indisponibilidade e descarta pensamento", async () => {
  resolve.mockResolvedValue({ ok: true, provider: routeFrom(cfg, "support") });
  const f = vi
    .fn()
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(new Response("", { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: "interno" },
                { text: '{"ok":true}' },
              ],
            },
          },
        ],
      }),
    );
  vi.stubGlobal("fetch", f);
  expect(await chatJson(z.object({ ok: z.boolean() }), turns)).toMatchObject({
    ok: true,
    data: { ok: true },
  });
  expect(f.mock.calls[2]![1].headers["x-goog-api-key"]).toBe("B");
  expect(f.mock.calls[2]![0]).toContain("second:generateContent");
});
it("não encaminha dados à reserva quando a chave falha", async () => {
  resolve.mockResolvedValue({ ok: true, provider: routeFrom(cfg, "support") });
  const f = vi
    .fn()
    .mockImplementation(async () => new Response("", { status: 401 }));
  vi.stubGlobal("fetch", f);
  expect((await chatJson(z.object({}), turns)).ok).toBe(false);
  expect(f).toHaveBeenCalled();
  expect(f.mock.calls.every((x) => x[0].endsWith("/messages"))).toBe(true);
});
it("decodifica arte do Gemini", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({
          candidates: [
            { content: { parts: [{ inlineData: { data: "YWJj" } }] } },
          ],
        }),
      ),
  );
  expect(
    (
      await geminiArt(routeFrom(cfg, "support", "x")!, "image", "foto", "1:1")
    ).toString(),
  ).toBe("abc");
});
