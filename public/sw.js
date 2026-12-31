// CRM instalável. Sem armazenamento de páginas, conversas ou anexos.
const PAGINA_SIN_CONEXION = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sem conexão</title>
<style>
  :root { color-scheme: light dark; --bg: #eff5f1; --card: white; --text: #15241f; --muted: #4b6159; --accent: #007939; --on: white; }
  @media (prefers-color-scheme: dark) { :root { --bg: #101815; --card: #19251f; --text: #eef7f2; --muted: #b8c9c1; --accent: #63df98; --on: #08291c; } }
  html, body { min-height: 100vh; min-height: 100dvh; margin: 0; }
  body { display: flex; align-items: center; justify-content: center; padding: 24px; box-sizing: border-box;
         background: var(--bg); color: var(--text); font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 22rem; text-align: center; background: var(--card); border-radius: 18px; padding: 1.5rem; box-shadow: 0 4px 22px #0728150d; }
  h1 { font-size: 1.25rem; margin: 0 0 .5rem; }
  p { margin: 0 0 1.25rem; color: var(--muted); }
  button { font: inherit; font-weight: 600; padding: .6rem 1.2rem; border-radius: 22px; min-height: 44px; border: 0;
           background: var(--accent); color: var(--on); cursor: pointer; }
</style>
</head>
<body>
<main>
  <svg width="40" height="40" viewBox="0 0 24 24" aria-hidden="true" stroke="var(--accent)" stroke-width="1.7" stroke-linecap="round" fill="none">
    <path d="M3 3l18 18M2 9a15 15 0 0 1 3-2M9 5a15 15 0 0 1 13 4M5 13a10 10 0 0 1 5-3M15 10a10 10 0 0 1 4 3M8 17a6 6 0 0 1 7-1M12 20h.01"/>
  </svg>
  <h1>Sem conexão</h1>
  <p>Verifique sua conexão com a internet para voltar ao CRM.</p>
  <button type="button">Tentar novamente</button>
</main>
<script>
  function tentar() {
    document.querySelector("button").disabled = true;
    window.removeEventListener("online", tentar);
    location.reload();
  }
  document.querySelector("button").addEventListener("click", tentar);
  window.addEventListener("online", tentar, { once: true });
</script>
</body>
</html>`;

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  // Solo navegaciones: el resto sigue su camino sin pasar por aquí.
  if (event.request.mode !== "navigate") return;
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || /^\/api(?:\/|$)/.test(url.pathname)) return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(PAGINA_SIN_CONEXION, {
          status: 503,
          headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
        })
    )
  );
});

// O aviso não leva texto da mensagem, nome do cliente ou destino fornecido pelo servidor.
self.addEventListener("push", (event) => {
  let payload;
  try {
    payload = event.data?.json();
  } catch {
    return;
  }
  const notices = {
    tasks: ["Lembrete de tarefa", "/tarefas"],
    calendar: ["Atualização na Agenda", "/agenda"],
    leads: ["Novo lead no funil", "/pipeline"],
    sla: ["Prazo de atendimento vencido", "/inbox?vista=esperando"],
  };
  if (typeof payload?.type === "string" && Object.hasOwn(notices, payload.type)) {
    const [title, url] = notices[payload.type];
    event.waitUntil(self.registration.showNotification(title, {
      body: "Abra o CRM para consultar os detalhes.", silent: true, data: { url },
    }));
    return;
  }
  const id = payload?.conversationId;
  if (payload?.type !== "inbox" || typeof id !== "string" || !/^[\w-]{1,128}$/.test(id)) return;
  // Mesma tag dos avisos da página para substituir o aviso da conversa sem tocar de novo.
  event.waitUntil(self.registration.showNotification("Nova mensagem", {
    body: "Abra a caixa de entrada do CRM para visualizar.",
    tag: id,
    renotify: false,
    silent: true,
    data: { url: "/inbox?conversation=" + id, pushAt: Date.now() },
  }));
});

// Uma aba de login ou a própria tela offline não tem o listener do CRM.
// Só consideramos o clique resolvido se a aplicação confirmar a navegação.
function abrirNaPagina(cliente, url) {
  return new Promise((resolve) => {
    const canal = new MessageChannel();
    const terminar = (aceito) => {
      clearTimeout(timer);
      canal.port1.close();
      resolve(aceito);
    };
    const timer = setTimeout(() => terminar(false), 900);
    canal.port1.onmessage = (e) => terminar(e.data === "ok");
    cliente.postMessage({ tipo: "abrir", url }, [canal.port2]);
  });
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const pedida = event.notification.data && event.notification.data.url;
  const url =
    typeof pedida === "string" && /^\/(?:(?:agenda|tarefas|pipeline)|inbox(\?(conversation=[\w%-]+(&vista=esperando)?|vista=esperando))?)$/.test(pedida) ? pedida : "/inbox";
  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const propia = ventanas.find((c) => new URL(c.url).origin === self.location.origin);
      if (propia) {
        try {
          if (await abrirNaPagina(propia, url)) {
            await propia.focus();
            return;
          }
        } catch {
          // A aba pode ter sido fechada enquanto o aviso estava aberto.
        }
      }
      await self.clients.openWindow(url);
    })()
  );
});
