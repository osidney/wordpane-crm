import { afterEach, expect, it, vi } from "vitest";
import { PhotoCache } from "@/components/inbox/photo-cache";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("compartilha consultas simultâneas e reutiliza a foto apenas na mesma caixa", async () => {
  vi.useFakeTimers();
  const get = vi.fn(async () => Response.json({ url: "/foto" }));
  vi.stubGlobal("fetch", get);
  const cache = new PhotoCache();
  await Promise.all([cache.load("a"), cache.load("a"), cache.load("a")]);
  await cache.load("a");
  expect(get).toHaveBeenCalledTimes(1);
  expect(cache.peek("a")?.url).toBe("/foto");
  expect(new PhotoCache().peek("a")).toBeUndefined();
  vi.advanceTimersByTime(600000);
  await cache.load("a");
  expect(get).toHaveBeenCalledTimes(2);
});

it("repete ausências e falhas com intervalo e remove a foto se o acesso for negado", async () => {
  vi.useFakeTimers();
  const get = vi.fn()
    .mockResolvedValueOnce(Response.json({ url: null }))
    .mockResolvedValueOnce(Response.json({ url: "/foto" }))
    .mockRejectedValueOnce(new Error())
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal("fetch", get);
  const cache = new PhotoCache();
  await cache.load("a");
  await cache.load("a");
  expect(get).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(60000);
  expect((await cache.load("a")).url).toBe("/foto");
  vi.advanceTimersByTime(600000);
  expect((await cache.load("a")).url).toBe("/foto");
  vi.advanceTimersByTime(30000);
  expect((await cache.load("a")).url).toBeNull();
});

it("limita a memória e preserva os contatos usados recentemente", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ url: "/foto" }));
  const cache = new PhotoCache();
  for (let i = 0; i < 200; i++) await cache.load(String(i));
  await cache.load("0");
  await cache.load("200");
  expect(cache.peek("0")).toBeDefined();
  expect(cache.peek("1")).toBeUndefined();
});
