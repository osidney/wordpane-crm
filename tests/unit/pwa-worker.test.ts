import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { mostrarAvisoSistema } from "@/components/avisos-de-mensajes";

const origin = "https://crm.test";
const worker = readFileSync("public/sw.js", "utf8");
const inbox = "/inbox?conversation=c1";

function setup() {
  const events: Record<string, (e: unknown) => void> = {};
  const openWindow = vi.fn();
  const matchAll = vi.fn().mockResolvedValue([]);
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const fetch = vi.fn().mockRejectedValue(new Error("offline"));
  const self = {
    addEventListener(name: string, listener: (e: unknown) => void) { events[name] = listener; },
    location: { origin }, clients: { openWindow, matchAll }, registration: { showNotification },
  };
  runInNewContext(worker, { self, fetch, URL, Response, MessageChannel, setTimeout, clearTimeout });
  function dispatch(name: string, fields: object) {
    let result;
    const waitUntil = (p: unknown) => { result = p; };
    events[name]!({ ...fields, waitUntil, respondWith: waitUntil });
    return result as Promise<Response> | undefined;
  }
  const click = (url: string) => dispatch("notificationclick", { notification: { close: vi.fn(), data: { url } } });
  return { dispatch, fetch, matchAll, openWindow, showNotification, click };
}

afterEach(() => { vi.unstubAllGlobals(); });

it("reconecta apenas a navegação GET local e não armazena dados", async () => {
  const { dispatch, fetch } = setup();
  const request = { url: origin + inbox, method: "GET", mode: "navigate" };
  for (const override of [{ method: "POST" }, { mode: "cors" }, { url: origin + "/api/x" }, { url: "https://example.org/" }]) {
    dispatch("fetch", { request: { ...request, ...override } });
  }
  expect(fetch).not.toHaveBeenCalled();
  const response = await dispatch("fetch", { request });
  expect(response?.status).toBe(503);
  expect(response?.headers.get("cache-control")).toBe("no-store");
  const html = await response!.text();
  expect(html).not.toContain(inbox);
  const window = new EventTarget();
  const reload = vi.fn();
  runInNewContext(html.split("<script>")[1]!.split("</script>")[0]!, {
    window, location: { reload }, document: { querySelector: () => new EventTarget() },
  });
  window.dispatchEvent(new Event("online"));
  window.dispatchEvent(new Event("online"));
  expect(reload).toHaveBeenCalledTimes(1);
});

it("push descarta conteúdo e URL externos e reutiliza a tag da conversa", async () => {
  const { dispatch, showNotification } = setup();
  for (const conversationId of ["", "../abc", 4, "c1"]) {
    await dispatch("push", { data: { json: () => ({ type: "inbox", conversationId, body: "privado", url: "//externo" }) } });
  }
  expect(showNotification).toHaveBeenCalledTimes(1);
  expect(showNotification).toHaveBeenCalledWith("Nova mensagem", expect.objectContaining({
    tag: "c1", renotify: false, silent: true, data: expect.objectContaining({ url: inbox }),
  }));
  expect(JSON.stringify(showNotification.mock.calls)).not.toMatch(/privado|externo/);
});

it("confirma abertura na aba do CRM e usa nova janela se não houver ouvinte", async () => {
  const { matchAll, click, openWindow } = setup();
  const focus = vi.fn();
  matchAll.mockResolvedValueOnce([{ url: origin, focus, postMessage: (_: unknown, [port]: MessagePort[]) => port!.postMessage("ok") }]);
  await click(inbox);
  expect(focus).toHaveBeenCalledOnce();
  expect(openWindow).not.toHaveBeenCalled();
  matchAll.mockResolvedValueOnce([{ url: origin, focus, postMessage: vi.fn() }]);
  await click(inbox);
  expect(openWindow).toHaveBeenCalledWith(inbox);
  await click("https://example.org/");
  expect(openWindow).toHaveBeenLastCalledWith("/inbox");
});

it("a página atualiza o aviso recente sem repetir o som e mantém mensagens seguintes", async () => {
  const showNotification = vi.fn();
  const getNotifications = vi.fn().mockResolvedValueOnce([{ tag: "c1", data: { pushAt: Date.now() } }]).mockResolvedValue([]);
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => ({ showNotification, getNotifications }) } });
  for (const cuerpo of ["a", "b"]) {
    await mostrarAvisoSistema({ titulo: "Teste", cuerpo, tag: "c1", url: inbox, alAbrir: vi.fn() });
  }
  expect(showNotification).toHaveBeenNthCalledWith(1, "Teste", expect.objectContaining({ body: "a", renotify: false }));
  expect(showNotification).toHaveBeenNthCalledWith(2, "Teste", expect.objectContaining({ body: "b", renotify: true }));
});

it.each([["tasks","/tarefas"],["sla","/inbox?vista=esperando"],["leads","/pipeline"],["calendar","/agenda"]])("aviso de %s navega apenas para seu módulo",async(type,url)=>{
 const {dispatch,showNotification,click,openWindow}=setup();
 await dispatch("push",{data:{json:()=>({type,url:"//externo",body:"privado"})}});
 expect(showNotification.mock.calls[0]?.[1].data.url).toBe(url);
 expect(JSON.stringify(showNotification.mock.calls)).not.toMatch(/privado|externo/);
 await click(url);
 expect(openWindow).toHaveBeenCalledWith(url);
});
