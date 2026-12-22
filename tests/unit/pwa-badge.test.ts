import { afterEach, expect, it, vi } from "vitest";
import { syncPwaBadge } from "@/lib/pwa-badge";

function device(matches: boolean, standalone = false) {
  const setAppBadge = vi.fn();
  const clearAppBadge = vi.fn();
  vi.stubGlobal("window", { matchMedia: () => ({ matches }) });
  vi.stubGlobal("navigator", { setAppBadge, clearAppBadge, standalone });
  return { setAppBadge, clearAppBadge };
}

afterEach(() => { vi.unstubAllGlobals(); });

it.each([[true, false], [false, true]])("atualiza e limpa o indicador instalado (%s, %s)", async (mode, ios) => {
  const { setAppBadge, clearAppBadge } = device(mode, ios);
  await syncPwaBadge(112);
  await syncPwaBadge(0);
  expect(setAppBadge).toHaveBeenCalledExactlyOnceWith(112);
  expect(clearAppBadge).toHaveBeenCalledOnce();
});

it("mantém a aba comum sem indicador, mas limpa o ícone ao sair", async () => {
  const { setAppBadge, clearAppBadge } = device(false);
  await syncPwaBadge(2);
  expect(setAppBadge).not.toHaveBeenCalled();
  await syncPwaBadge(0, true);
  expect(clearAppBadge).toHaveBeenCalledOnce();
});

it("tolera API ausente ou recusada", async () => {
  const { setAppBadge } = device(true);
  setAppBadge.mockRejectedValue(new Error("denied"));
  await expect(syncPwaBadge(5)).resolves.toBeUndefined();
  vi.stubGlobal("navigator", {});
  await expect(syncPwaBadge(1)).resolves.toBeUndefined();
  await expect(syncPwaBadge(0)).resolves.toBeUndefined();
});
