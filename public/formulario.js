(() => {
  const script = document.currentScript;
  const id = script.dataset.form;
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  const frame = document.createElement("iframe");
  const url = new URL("/f/" + id, script.src);
  const source = new URL(location.href);
  for (const k of [
    "utm_source",
    "utm_campaign",
    "utm_medium",
    "utm_term",
    "utm_content",
    "gclid",
    "gbraid",
    "wbraid",
    "fbc",
    "fbclid",
  ])
    if (source.searchParams.has(k))
      url.searchParams.set(k, source.searchParams.get(k));
  frame.referrerPolicy = "no-referrer";
  frame.src = url.href;
  frame.title = "Formulário";
  frame.style.cssText = "display:block;width:100%;height:780px;border:0";
  if (!script.dataset.popup) {
    script.after(frame);
    return;
  }
  const modal = document.createElement("dialog"),
    open = document.createElement("button"),
    close = document.createElement("button");
  open.textContent = script.dataset.popup;
  open.type = close.type = "button";
  close.textContent = "Fechar";
  modal.style.cssText =
    "width:min(650px,95vw);border:0;border-radius:16px;padding:12px;margin:auto";
  frame.style.height = "76dvh";
  open.onclick = () => {
    if (!frame.isConnected) modal.append(frame);
    modal.showModal();
  };
  close.onclick = () => modal.close();
  modal.append(close);
  script.after(open, modal);
})();
