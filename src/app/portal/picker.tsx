"use client";
import Link from "next/link";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Search,
  X,
  ArrowUpRight,
  Sparkles,
} from "lucide-react";
import { leavePortal } from "./actions";
import { getPortalIndex } from "./portal-index";
import { guideIntent } from "./guide";
import { guideAnswer, matchPortal, type PortalResult } from "./portal-match";

type Option = {
  id: string;
  label: string;
  url: string;
  icon: ReactNode;
  count?: number;
};
const groups = [
  ["Principal", "inicio", "pendencias", "agenda"],
  [
    "Negócios",
    "servicos",
    "catalogo",
    "orcamentos",
    "propostas",
    "contratos",
    "financeiro",
    "notas",
  ],
  [
    "Meu espaço",
    "cursos",
    "publicacoes",
    "agency",
    "academia",
    "barber",
    "clinic",
    "petshop",
    "legal",
    "aesthetics",
    "solicitacoes",
    "cadastro",
  ],
];
type Mode = "menu" | "search" | "alerts" | "guide";
export function PortalPicker({
  active,
  options,
  logo,
  avatar,
  name,
  role,
  initial,
  serviceMenu = false,
}: {
  active: string;
  options: Option[];
  logo: ReactNode;
  avatar: ReactNode;
  name: string;
  role: string;
  initial?: PortalResult[];
  serviceMenu?: boolean;
}) {
  const [mode, setMode] = useState<Mode>("menu");
  const [query, changeQuery] = useState("");
  const [topic, setTopic] = useState("");
  const [asking, setAsking] = useState(false);
  const request = useRef(0);
  function setQuery(value: string) {
    request.current++;
    changeQuery(value);
    setTopic("");
    setAsking(false);
  }
  async function ask() {
    const current = ++request.current;
    setAsking(true);
    const answer = await guideIntent(query).catch(() => null);
    if (request.current === current) {
      setTopic(answer ?? "indisponível");
      setAsking(false);
    }
  }
  const [items, setItems] = useState(initial);
  const [failure, setFailure] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [keyboard, setKeyboard] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const resize = () =>
      setKeyboard(
        viewport.height < innerHeight - 120 &&
          !!document.activeElement?.matches("input,textarea"),
      );
    viewport.addEventListener("resize", resize);
    return () => viewport.removeEventListener("resize", resize);
  }, []);
  const current = options.find((o) => o.id === active)!;
  const pending = items?.filter((r) => r.group === "Pendências");
  function open(next: Mode) {
    setMode(next);
    setQuery("");
    setFailure(false);
    if (next !== "menu" && !items)
      getPortalIndex()
        .then(setItems)
        .catch(() => setFailure(true));
    dialog.current?.showModal();
    requestAnimationFrame(() =>
      dialog.current?.querySelector("input")?.focus(),
    );
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        open("search");
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  const close = () => dialog.current?.close();
  const menu = (
    <>
      <Link href="/portal" className="client-logo" onClick={close}>
        {logo}
        <span>Portal do cliente</span>
      </Link>
      <nav aria-label="Menu do portal">
        {groups.map(([title, ...ids]) => {
          const links = ids.flatMap((id) => options.filter((o) => o.id === id));
          return links.length ? (
            <div key={title}>
              <h2>{title}</h2>
              {links.map((o) => (
                <Link
                  href={o.url}
                  prefetch={false}
                  key={o.id}
                  aria-current={active === o.id ? "page" : undefined}
                  onClick={close}
                >
                  {o.icon}
                  {o.label}
                  {!!o.count && <b>{o.count}</b>}
                </Link>
              ))}
            </div>
          ) : null;
        })}
      </nav>
      <div className="client-self">
        <Link href="/portal?guia=cadastro" onClick={close}>
          {avatar}
          <span>
            {name}
            <small>{role}</small>
          </span>
        </Link>
        <form action={leavePortal}>
          <button aria-label="Sair do portal" title="Sair do portal">
            <LogOut size={18} />
          </button>
        </form>
      </div>
    </>
  );
  const sections = options.map((o) => ({
    title: o.label,
    detail: "",
    href: o.url,
    group: "Seções",
  }));
  const question =
    mode === "guide" && topic && topic !== "indisponível" && topic !== "outro"
      ? topic
      : query;
  const search = matchPortal(question, sections, items ?? []);
  const results =
    mode === "alerts"
      ? (items?.filter(
          (r) => r.group === "Pendências" || r.group === "Atividade recente",
        ) ?? [])
      : search;
  const quick = [
    "inicio",
    "servicos",
    "financeiro",
    "cursos",
    "solicitacoes",
    "agenda",
    "cadastro",
  ]
    .flatMap((id) => options.filter((o) => o.id === id))
    .slice(0, 4);
  return (
    <>
      {!serviceMenu && <aside className="client-side">{menu}</aside>}
      <header className="client-top">
        <button
          aria-label="Abrir menu"
          className="client-mobile"
          onClick={() => open("menu")}
        >
          <Menu />
        </button>
        {serviceMenu ? <>
          <Link className="client-logo ps-logo" href="/portal">{logo}<span>Portal do cliente</span></Link>
          <nav className="ps-links" aria-label="Navegação principal">
            {["inicio", "servicos", "propostas", "financeiro", "solicitacoes"].map(id => {
              const option = options.find(item => item.id === id);
              return option && <Link key={id} prefetch={false} href={option.url} aria-current={active === id ? "page" : undefined}>
                {option.icon}{id === "servicos" ? "Serviços" : option.label}
              </Link>;
            })}
          </nav>
          <strong className="ps-current">{current.label}</strong>
        </> : <>
          <span>Portal do cliente <ChevronRight size={15} /></span>
          <strong>{current.label}</strong>
        </>}
        <button
          className="client-search"
          onClick={() => open("search")}
          aria-label="Buscar no portal"
        >
          <Search size={17} />
          <span>Buscar no portal</span>
          <kbd>⌘ K</kbd>
        </button>
        <button
          title="Assistente do portal"
          aria-label="Assistente do portal"
          onClick={() => open("guide")}
        >
          <Sparkles size={18} />
        </button>
        <button
          data-pending={!!pending?.length}
          aria-label="Notificações"
          title="Notificações"
          onClick={() => open("alerts")}
        >
          <Bell size={18} />
        </button>
        <Link href="/portal?guia=cadastro" aria-label="Minha conta">
          {avatar}
        </Link>
      </header>
      <nav
        className="client-bottom"
        data-keyboard={keyboard}
        aria-label="Atalhos do portal"
      >
        {quick.map((o) => (
          <Link
            prefetch={false}
            key={o.id}
            href={o.url}
            aria-current={o.id === active ? "page" : undefined}
          >
            {o.icon}
            {(
              {
                inicio: "Início",
                servicos: "Serviços",
                cursos: "Cursos",
                cadastro: "Conta",
                solicitacoes: "Suporte",
              } as Record<string, string>
            )[o.id] ?? o.label}
          </Link>
        ))}
        <button onClick={() => open("menu")}>
          <Menu size={19} />
          Menu
        </button>
      </nav>
      <dialog
        ref={dialog}
        className={
          mode === "menu" ? "client-drawer client-side" : "client-dialog"
        }
        aria-label={
          {
            menu: "Navegação",
            alerts: "Notificações",
            search: "Buscar no portal",
            guide: "Assistente do portal",
          }[mode]
        }
        onClick={(e) => {
          if (e.target === dialog.current) {
            const r = e.currentTarget.getBoundingClientRect();
            if (
              e.clientX < r.left ||
              e.clientX > r.right ||
              e.clientY < r.top ||
              e.clientY > r.bottom
            )
              close();
          }
        }}
      >
        <button className="client-close" aria-label="Fechar" onClick={close}>
          <X size={20} />
        </button>
        {mode === "menu" ? (
          menu
        ) : (
          <>
            <h2>
              {mode === "alerts"
                ? "Notificações"
                : mode === "guide"
                  ? "Como posso ajudar?"
                  : "Buscar no portal"}
            </h2>
            {mode !== "alerts" && (
              <input
                type="search"
                maxLength={400}
                aria-label="Pesquisa"
                placeholder={
                  mode === "guide"
                    ? "Ex. Quando vence minha fatura?"
                    : "Seções, cursos, serviços e atividades"
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            )}
            {mode === "guide" && (
              <>
                <p>
                  Escolha um assunto ou escreva sua pergunta. A busca consulta
                  apenas os registros do seu portal.
                </p>
                <div className="portal-actions">
                  {[
                    "O que está pendente?",
                    "Quando é minha reunião?",
                    ...(options.some((o) => o.id === "financeiro")
                      ? ["Minhas faturas"]
                      : []),
                    ...(options.some((o) => o.id === "cursos")
                      ? ["Meus certificados"]
                      : []),
                    ...(options.some((o) => o.id === "solicitacoes")
                      ? ["Preciso de ajuda"]
                      : []),
                  ].map((q) => (
                    <button
                      className="portal-text-button"
                      key={q}
                      onClick={() => setQuery(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                {query.trim().length >= 3 && (
                  <>
                    <button
                      className="portal-button"
                      disabled={asking}
                      onClick={ask}
                    >
                      <Sparkles size={16} />
                      {asking ? "Analisando…" : "Interpretar com IA"}
                    </button>
                    <p>
                      <small>
                        Somente a pergunta será enviada ao provedor de IA. Não
                        inclua dados pessoais ou senhas.
                      </small>
                    </p>
                  </>
                )}
                <div role="status">
                  {topic === "indisponível" && (
                    <p>IA indisponível. Mantivemos a busca do portal.</p>
                  )}
                  {items && (
                    <strong>{guideAnswer(question, sections, items)}</strong>
                  )}
                </div>
              </>
            )}
            {failure ? (
              <p role="alert">
                Não foi possível consultar os registros. Feche e tente
                novamente.
              </p>
            ) : !items ? (
              <p role="status">Consultando seus registros…</p>
            ) : null}
            <div aria-live="polite">
              {items && !results.length && (
                <p>
                  {mode === "alerts"
                    ? "Nenhuma atualização por enquanto."
                    : "Nenhum resultado. Tente outra palavra ou consulte o menu."}
                </p>
              )}
              {results.map((r, j) => (
                <Link
                  key={r.href + j}
                  href={r.href}
                  onClick={close}
                  prefetch={false}
                >
                  <span>
                    <small>{r.group}</small>
                    <strong>{r.title}</strong>
                    {r.detail}
                  </span>
                  <ArrowUpRight size={17} />
                </Link>
              ))}
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
