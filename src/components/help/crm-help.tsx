"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronRight,
  Headphones,
  Headset,
  ChartNoAxesCombined,
  CircleDollarSign,
  Settings,
  CalendarDays,
  BookOpen,
  CircleHelp,
  Play,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { supportHref } from "@/lib/wordpane-support";
import {
  availableTopics,
  commonIssues,
  matchTopic,
  searchTopics,
  type HelpTopic,
} from "@/lib/crm-help";

type Props = {
  items: readonly { href: string }[];
  userKey: string;
  aiEnabled?: boolean;
};
type Tour = { href: string; index: number };
const normalize = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

function Guide({
  topic,
  index,
  change,
  pause,
  finish,
}: {
  topic: HelpTopic;
  index: number;
  change: (index: number) => void;
  pause: () => void;
  finish: () => void;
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
      const candidates = Array.from(
        main!.querySelectorAll<HTMLElement>(
          "a,button,label,summary,input,select,h1,h2,h3",
        ),
      ).filter(
        (el) =>
          el.offsetWidth &&
          el.offsetHeight &&
          !el.closest("[hidden], [inert], dialog"),
      );
      const targetElement = candidates.find((el) =>
        [
          el.getAttribute("aria-label"),
          el.getAttribute("placeholder"),
          el.innerText,
        ].some(
          (v) =>
            v &&
            keys.some(
              (k) => normalize(v) === k || normalize(v).startsWith(k + "\n"),
            ),
        ),
      );
      if (!targetElement) return;
      highlighted = targetElement;
      highlighted.setAttribute("data-wp-guide", "active");
      highlighted.scrollIntoView({ block: "center", inline: "nearest" });
      setAbove(
        highlighted.getBoundingClientRect().top > window.innerHeight / 2,
      );
    }
    mark();
    const observer = new MutationObserver(mark);
    observer.observe(main, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      highlighted?.removeAttribute("data-wp-guide");
    };
  }, [target]);
  return (
    <div
      className={`fixed z-[90] right-3 max-h-[48dvh] w-[min(23rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border bg-background p-4 text-sm text-foreground shadow-xl ${above ? "top-3" : "bottom-3"}`}
      role="dialog"
      aria-label={topic.label}
      ref={ref}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          pause();
        }
      }}
    >
      <style>
        {
          'main [data-wp-guide="active"] { outline:3px solid var(--accent);outline-offset:2px;box-shadow:0 0 0 7px var(--accent-tint); }'
        }
      </style>
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-brand-text">
          {topic.label} · {index + 1}/{topic.steps.length}
        </span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Pausar tour"
          onClick={pause}
        >
          <X size={16} />
        </Button>
      </div>
      <p aria-live="polite" className="mb-4">
        {text}
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={pause}>
          Continuar depois
        </Button>
        {index > 0 && (
          <Button size="sm" variant="outline" onClick={() => change(index - 1)}>
            Voltar
          </Button>
        )}
        {index < topic.steps.length - 1 ? (
          <Button size="sm" onClick={() => change(index + 1)}>
            Avançar
          </Button>
        ) : (
          <Button size="sm" onClick={finish}>
            Concluir tour
          </Button>
        )}
      </div>
    </div>
  );
}

const areas = [
  {
    name: "Atendimento",
    icon: Headphones,
    paths: ["inbox", "contacts", "emails", "agent", "follow-up"],
  },
  {
    name: "Vendas e marketing",
    icon: ChartNoAxesCombined,
    paths: [
      "pipeline",
      "propostas",
      "prospeccao",
      "redes-sociais",
      "automacoes-instagram",
      "marketing",
      "campanhas",
      "formularios",
      "inteligencia",
      "results",
    ],
  },
  {
    name: "Organização",
    icon: CalendarDays,
    paths: ["agenda", "meu-dia", "tarefas", "projetos", "cursos"],
  },
  {
    name: "Financeiro",
    icon: CircleDollarSign,
    paths: ["recorrencias", "servicos", "contratos", "notas-fiscais"],
  },
  { name: "Configuração", icon: Settings, paths: ["settings", "onboarding"] },
];
function areaOf(href: string) {
  return areas.find((a) => a.paths.includes(href.split("/")[1]!)) ?? areas[4]!;
}
function Center({
  initial,
  support,
  options,
  start,
  saved,
  aiEnabled,
  close,
}: {
  initial: string;
  support: string;
  options: HelpTopic[];
  start: (t: Tour) => void;
  saved?: Tour;
  aiEnabled: boolean;
  close: () => void;
}) {
  const path = usePathname();
  const [q, setQ] = useState(initial);
  const [area, filter] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const matches = q.trim()
    ? searchTopics(q, options)
    : area
      ? options.filter((t) => areaOf(t.href).name === area)
      : options;
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [answer, setAnswer] = useState<HelpTopic | undefined>(() =>
    initial ? matchTopic(initial, options) : undefined,
  );
  const active = options.find((t) => t.href === path);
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
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: request.signal,
        body: JSON.stringify({
          question: q,
          paths: options.map((t) => t.href),
        }),
      });
      if (!result.ok) throw Error();
      const { href } = await result.json();
      const suggestion = options.find((t) => t.href === href);
      setAnswer(suggestion ?? matchTopic(q, options));
      setNotice(
        suggestion
          ? "Guia recomendado pela IA"
          : "A IA não encontrou um guia específico. Veja as opções locais.",
      );
    } catch {
      setNotice("A IA está indisponível. A busca local continua funcionando.");
      setAnswer(matchTopic(q, options));
    } finally {
      window.clearTimeout(timeout);
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      wide
      title="Central de ajuda"
      description="Consulte um passo a passo ou faça um tour sem alterar dados."
      icon={CircleHelp}
      onClose={close}
    >
      <div ref={top} className="grid min-w-0 gap-5">
        <div className="grid min-w-0 gap-4 rounded-2xl border bg-gradient-to-br from-brand-tint to-card p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-xl font-bold tracking-tight sm:text-2xl">
              Como posso ajudar?
            </h3>
            <div className="flex flex-wrap gap-2">
              <Link
                href={support}
                prefetch={false}
                className={buttonVariants({ size: "sm", variant: "outline" })}
                onClick={close}
              >
                <Headset size={16} aria-hidden />
                Suporte do CRM
              </Link>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  close();
                  window.dispatchEvent(new Event("wp:onboarding"));
                }}
              >
                <BookOpen size={16} />
                Primeiros passos
              </Button>
              {saved && (
                <Button size="sm" onClick={() => start(saved)}>
                  <Play size={16} />
                  Retomar tour
                </Button>
              )}
              {active && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => start({ href: active.href, index: 0 })}
                >
                  Tour desta tela
                </Button>
              )}
            </div>
          </div>
          <form
            className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              const topic = matchTopic(q, options);
              setAnswer(topic);
              setNotice(
                topic
                  ? "Guia encontrado"
                  : "Não encontrei esse assunto. Escolha um dos guias disponíveis.",
              );
            }}
          >
            <label className="flex min-w-0 items-center gap-2 rounded-xl border bg-card px-3 focus-within:border-brand">
              <Search size={18} className="shrink-0 text-text-2" />
              <span className="sr-only">Como posso ajudar?</span>
              <input
                value={q}
                maxLength={300}
                disabled={busy}
                placeholder="Como importar contatos?"
                className="min-w-0 flex-1 bg-transparent py-3 text-sm outline-none"
                onChange={(e) => {
                  filter("");
                  setQ(e.target.value);
                  setAnswer(undefined);
                  setNotice("");
                }}
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || q.trim().length < 3}>
                Buscar guia
              </Button>
              {aiEnabled && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || q.trim().length < 3}
                  onClick={ask}
                >
                  <Sparkles size={16} />
                  {busy ? "Consultando…" : "Consultar IA"}
                </Button>
              )}
            </div>
            {aiEnabled && (
              <small className="text-text-2 sm:col-span-2">
                Consultar IA envia a pergunta ao provedor configurado e pode
                gerar custos. Não inclua senhas nem dados de clientes.
              </small>
            )}
          </form>
        </div>
        {notice && (
          <div role="status" className="text-sm">
            {notice}
          </div>
        )}
        {!answer && !q.trim() && (
          <div className="flex flex-wrap items-center gap-2">
            <strong className="mr-1 text-sm">Dúvidas frequentes</strong>
            {[
              ["/inbox", "Como assinar respostas?"],
              ["/tarefas", "Como funciona a matriz?"],
              ["/redes-sociais", "Como gerar imagens?"],
              ["/contacts", "Como importar contatos?"],
            ].map(
              ([path, text]) =>
                options.some((t) => t.href === path) && (
                  <Button
                    key={path}
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      filter("");
                      setQ(text!);
                      setNotice("");
                      setAnswer(options.find((t) => t.href === path));
                    }}
                  >
                    {text}
                  </Button>
                ),
            )}
          </div>
        )}
        {answer && (
          <section className="grid gap-4 rounded-2xl border bg-card p-4 text-sm sm:p-5">
            <h3 className="text-lg font-bold">{answer.label}</h3>
            <ol className="space-y-3">
              {answer.steps.map(([k, v], i) => (
                <li className="flex items-start gap-3 leading-relaxed" key={k}>
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-bold text-brand-ink">
                    {i + 1}
                  </span>
                  {v}
                </li>
              ))}
            </ol>
            {commonIssues[answer.href] && (
              <aside className="rounded-lg border bg-card p-3">
                <strong>Se algo não funcionar</strong>
                <p className="mt-1 text-text-2">{commonIssues[answer.href]}</p>
              </aside>
            )}
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => start({ href: answer.href, index: 0 })}>
                <Play size={15} />
                Abrir tour
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  filter("");
                  setQ("");
                  setAnswer(undefined);
                  setNotice("");
                }}
              >
                Todos os guias
              </Button>
            </div>
          </section>
        )}
        {q.trim() && !matches.length && !answer && (
          <p className="text-sm text-text-2">
            Tente o nome do módulo ou uma palavra como “contatos”. Se uma opção
            estiver ausente, confirme com o gestor se o módulo e a permissão
            estão ativos.
          </p>
        )}
        <details open={!answer}>
          <summary className="cursor-pointer font-semibold">
            {matches.length && q.trim()
              ? "Guias relacionados"
              : "Guias disponíveis"}{" "}
            · {matches.length || options.length}
          </summary>
          {!q.trim() && (
            <div className="mt-3 flex flex-wrap gap-2">
              {[
                "",
                ...areas
                  .filter((a) => options.some((t) => areaOf(t.href) === a))
                  .map((a) => a.name),
              ].map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-pressed={name === area}
                  className="rounded-full border px-3 py-2 text-xs font-semibold aria-pressed:border-brand aria-pressed:bg-brand-tint aria-pressed:text-brand-ink"
                  onClick={() => filter(name)}
                >
                  {name || "Todos"}
                </button>
              ))}
            </div>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(matches.length ? matches : options).map((t) => {
              const group = areaOf(t.href),
                Icon = group.icon;
              return (
                <button
                  type="button"
                  key={t.href}
                  className="flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left text-sm font-semibold transition-colors hover:border-brand hover:bg-subtle"
                  onClick={() => {
                    setAnswer(t);
                    setNotice("");
                    top.current?.scrollIntoView({ block: "start" });
                  }}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-ink">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    {t.label}
                    <small className="mt-1 block text-xs font-normal text-text-2">
                      {group.name} · {t.steps.length} passos
                    </small>
                  </span>
                  <ChevronRight size={15} className="shrink-0 text-text-2" />
                </button>
              );
            })}
          </div>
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
  const [initial, prefill] = useState("");
  const storage = "wp:help:v1:" + userKey;
  const paths = JSON.stringify(options.map((t) => t.href));
  useEffect(() => {
    const allowed: string[] = JSON.parse(paths);
    function help(e: Event) {
      const q = (e as CustomEvent).detail?.question;
      prefill(typeof q === "string" ? q.slice(0, 300) : "");
      setTour(undefined);
      setSaved(undefined);
      try {
        const prev = JSON.parse(localStorage.getItem(storage) ?? "null");
        if (allowed.includes(prev?.href)) setSaved(prev);
      } catch {
        /* armazenamento opcional */
      }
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
    if (previousPath.current !== path && tour?.href !== path)
      setTour(undefined);
    previousPath.current = path;
  }, [path, tour]);
  const topic = options.find((t) => t.href === tour?.href);
  useEffect(() => {
    if (!tour || !topic || path !== tour.href) return;
    try {
      localStorage.setItem(storage, JSON.stringify(tour));
    } catch {
      /* navegação privada */
    }
  }, [path, topic, tour, storage]);
  if (open)
    return createPortal(
      <Center
        initial={initial}
        support={supportHref(path, items)}
        options={options}
        aiEnabled={aiEnabled}
        close={() => setOpen(false)}
        saved={
          saved &&
          Number.isInteger(saved.index) &&
          saved.index >= 0 &&
          options.some(
            (t) => t.href === saved.href && saved.index < t.steps.length,
          )
            ? saved
            : undefined
        }
        start={(next) => {
          setOpen(false);
          setTour(next);
          if (path !== next.href) router.push(next.href);
        }}
      />,
      document.body,
    );
  if (!topic || !tour || path !== tour.href) return null;
  return createPortal(
    <Guide
      topic={topic}
      index={tour.index}
      change={(index) => setTour({ ...tour, index })}
      pause={() => setTour(undefined)}
      finish={() => {
        setTour(undefined);
        try {
          localStorage.removeItem(storage);
        } catch {
          /* navegação privada */
        }
        window.dispatchEvent(
          new CustomEvent("wp:tour-finished", { detail: { href: tour.href } }),
        );
      }}
    />,
    document.body,
  );
}
