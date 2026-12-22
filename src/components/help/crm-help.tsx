"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { BookOpen, CircleHelp, Play, Search, Sparkles, X } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { availableTopics, matchTopic, type HelpTopic } from "@/lib/crm-help";

type Props = { items: readonly { href: string }[]; userKey: string; aiEnabled?: boolean };
type Tour = { href: string; index: number };
const normalize = (s: string) => s.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function Guide({ topic, index, change, pause, finish }: {
  topic: HelpTopic; index: number; change: (index: number) => void; pause: () => void; finish: () => void;
}) {
  const [target, text] = topic.steps[index]!;
  const [above, setAbove] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.focus({ preventScroll: true });
    const main = document.querySelector("main");
    if (!main) return;
    const keys = normalize(target).split("|");
    let highlighted: HTMLElement | undefined;
    function mark() {
      if (highlighted?.isConnected) return;
      const candidates = Array.from(main!.querySelectorAll<HTMLElement>("a,button,label,summary,input,select,h1,h2,h3"))
        .filter(el => el.offsetWidth && el.offsetHeight && !el.closest("[hidden], [inert], dialog"));
      const targetElement = candidates.find(el => [el.getAttribute("aria-label"), el.getAttribute("placeholder"), el.innerText]
        .some(v => v && keys.some(k => normalize(v) === k || normalize(v).startsWith(k+"\n"))));
      if (!targetElement) return;
      highlighted = targetElement;
      highlighted.setAttribute("data-wp-guide", "active");
      highlighted.scrollIntoView({ block: "center", inline: "nearest" });
      setAbove(highlighted.getBoundingClientRect().top > window.innerHeight / 2);
    }
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(main, { childList: true, subtree: true });
    return () => { observer.disconnect(); highlighted?.removeAttribute("data-wp-guide"); };
  }, [target]);
  return (
    <div className={`fixed z-[90] right-3 max-h-[48dvh] w-[min(23rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border bg-background p-4 text-sm text-foreground shadow-xl ${above ? "top-3" : "bottom-3"}`}
      role="dialog" aria-label={topic.label} ref={ref} tabIndex={-1}
      onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); pause(); } }}>
      <style>{'main [data-wp-guide="active"] { outline:3px solid var(--accent);outline-offset:2px;box-shadow:0 0 0 7px var(--accent-tint); }'}</style>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-brand-text">{topic.label} · {index + 1}/{topic.steps.length}</span>
        <Button type="button" size="icon" variant="ghost" aria-label="Pausar tour" onClick={pause}><X size={16}/></Button>
      </div>
      <p aria-live="polite" className="mb-4">{text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={pause}>Continuar depois</Button>
        {index > 0 && <Button size="sm" variant="outline" onClick={() => change(index - 1)}>Voltar</Button>}
        {index < topic.steps.length - 1 ? <Button size="sm" onClick={() => change(index + 1)}>Avançar</Button> :
          <Button size="sm" onClick={finish}>Concluir tour</Button>}
      </div>
    </div>
  );
}

function Center({ options, start, saved, aiEnabled, close }: {
  options: HelpTopic[]; start: (t: Tour) => void; saved?: Tour; aiEnabled: boolean; close: () => void;
}) {
  const path = usePathname();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [answer, setAnswer] = useState<HelpTopic>();
  const active = options.find(t => t.href === path);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function ask() {
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setNotice("");
    const timeout = window.setTimeout(() => request.abort(), 15000);
    try {
      const result = await fetch("/api/agent/crm-help", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: request.signal,
        body: JSON.stringify({ question: q, paths: options.map(t => t.href) }),
      });
      if (!result.ok) throw Error();
      const { href } = await result.json();
      const suggestion = options.find(t => t.href === href);
      setAnswer(suggestion ?? matchTopic(q, options));
      setNotice(suggestion ? "Guia recomendado pela IA" : "A IA não encontrou um guia específico. Veja as opções locais.");
    } catch {
      setNotice("A IA está indisponível. A busca local continua funcionando.");
      setAnswer(matchTopic(q, options));
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }
  return (
    <CrmDialog title="Central de ajuda" description="Consulte um passo a passo ou faça um tour sem alterar dados." icon={CircleHelp} onClose={close}>
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => { close(); window.dispatchEvent(new Event("wp:onboarding")); }}><BookOpen size={16}/>Primeiros passos</Button>
          {saved && <Button onClick={() => start(saved)}><Play size={16}/>Retomar tour</Button>}
          {active && <Button variant="outline" onClick={() => start({ href: active.href, index: 0 })}>Tour desta tela</Button>}
        </div>
        <form className="grid gap-2" onSubmit={e => {
          e.preventDefault();
          const topic = matchTopic(q, options);
          setAnswer(topic);
          setNotice(topic ? "Guia encontrado" : "Não encontrei esse assunto. Escolha um dos guias disponíveis.");
        }}>
          <label className="grid gap-1 text-sm font-medium">Como posso ajudar?
            <input value={q} maxLength={300} disabled={busy} placeholder="Como importar contatos?" className="min-w-0 rounded-lg border bg-background p-2" onChange={e => { setQ(e.target.value); setAnswer(undefined); setNotice(""); }}/>
          </label>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy || q.trim().length < 3}><Search size={16}/>Buscar guia</Button>
            {aiEnabled && <Button type="button" variant="outline" disabled={busy || q.trim().length < 3} onClick={ask}><Sparkles size={16}/>{busy ? "Consultando…" : "Consultar IA"}</Button>}
          </div>
          {aiEnabled && <small className="text-text-2">Consultar IA envia a pergunta ao provedor configurado e pode gerar custos. Não inclua senhas nem dados de clientes.</small>}
        </form>
        <div role="status" className="text-sm">{notice}</div>
        {answer && <section className="grid gap-3 rounded-xl border bg-subtle p-3 text-sm">
          <h3 className="font-semibold">{answer.label}</h3>
          <ol className="list-decimal space-y-1 pl-5">{answer.steps.map(([k,v]) => <li key={k}>{v}</li>)}</ol>
          <Button onClick={() => start({ href: answer.href, index: 0 })}>Abrir tour</Button>
        </section>}
        <details open={!answer}><summary className="cursor-pointer font-semibold">Guias disponíveis</summary>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">{options.map(t =>
            <button type="button" className="rounded-xl border p-3 text-left text-sm font-medium hover:bg-subtle" key={t.href}
              onClick={() => start({ href: t.href, index: 0 })}>{t.label}</button>)}</div>
        </details>
      </div>
    </CrmDialog>
  );
}

export function CrmHelp({ items, userKey, aiEnabled = false }: Props) {
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [tour, setTour] = useState<Tour>();
  const [saved, setSaved] = useState<Tour>();
  const options = availableTopics(items);
  const storage = "wp:help:v1:" + userKey;
  const paths = JSON.stringify(options.map(t => t.href));
  useEffect(() => {
    const allowed: string[] = JSON.parse(paths);
    function help() {
      setTour(undefined);
      setSaved(undefined);
      try {
        const prev = JSON.parse(localStorage.getItem(storage) ?? "null");
        if (allowed.includes(prev?.href)) setSaved(prev);
      } catch { /* armazenamento opcional */ }
      setOpen(true);
    }
    function start(e: Event) {
      const href = (e as CustomEvent).detail?.href;
      if (!allowed.includes(href)) return;
      setOpen(false);
      setTour({ href, index: 0 });
      if (href !== window.location.pathname) router.push(href);
    }
    window.addEventListener("wp:help", help);
    window.addEventListener("wp:tour", start);
    return () => {
      window.removeEventListener("wp:help", help);
      window.removeEventListener("wp:tour", start);
    };
  }, [paths, router, storage]);
  const previousPath = useRef(path);
  useEffect(() => {
    if (previousPath.current !== path && tour?.href !== path) setTour(undefined);
    previousPath.current = path;
  }, [path, tour]);
  const topic = options.find(t => t.href === tour?.href);
  useEffect(() => {
    if (!tour || !topic || path !== tour.href) return;
    try { localStorage.setItem(storage, JSON.stringify(tour)); } catch { /* navegação privada */ }

  }, [path, topic, tour, storage]);
  if (open) return createPortal(<Center options={options} aiEnabled={aiEnabled} close={() => setOpen(false)}
    saved={saved && Number.isInteger(saved.index) && saved.index >= 0 && options.some(t => t.href === saved.href && saved.index < t.steps.length) ? saved : undefined}
    start={next => {
      setOpen(false);
      setTour(next);
      if (path !== next.href) router.push(next.href);
    }}/>, document.body);
  if (!topic || !tour || path !== tour.href) return null;
  return createPortal(<Guide topic={topic} index={tour.index}
    change={index => setTour({ ...tour, index })} pause={() => setTour(undefined)}
    finish={() => {
      setTour(undefined);
      try { localStorage.removeItem(storage); } catch { /* navegação privada */ }
      window.dispatchEvent(new CustomEvent("wp:tour-finished", { detail: { href: tour.href } }));
    }} />, document.body);
}
