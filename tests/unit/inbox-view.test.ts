import { afterEach, expect, it, vi } from "vitest";
import { readView, viewKey } from "@/components/inbox/inbox-view";

afterEach(() => vi.unstubAllGlobals());

it("mantém lista e detalhes independentes por usuário e empresa", () => {
  const values = new Map([
    [viewKey("empresa1.user1", "list"), "1"],
    [viewKey("empresa1.user1", "details"), "0"],
  ]);
  vi.stubGlobal("localStorage", { getItem: (key: string) => values.get(key) ?? null });
  expect(readView("empresa1.user1", "list", false)).toBe(true);
  expect(readView("empresa1.user1", "details", true)).toBe(false);
  expect(readView("empresa1.user2", "list", false)).toBe(false);
  expect(readView("empresa2.user1", "details", true)).toBe(true);
});

it("ignora preferências inválidas e não consulta dados de uma sessão sem identidade", () => {
  const getItem = vi.fn(() => "antigo");
  vi.stubGlobal("localStorage", { getItem });
  expect(readView("", "list", false)).toBe(false);
  expect(getItem).not.toHaveBeenCalled();
  expect(readView("a.b", "details", true)).toBe(true);
  expect(readView("a.b", "list", false)).toBe(false);
});

it("permite navegar com armazenamento local bloqueado", () => {
  vi.stubGlobal("localStorage", { getItem() { throw Error("indisponível"); } });
  expect(readView("a.b", "details", true)).toBe(true);
});
