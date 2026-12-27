"use client";

import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  KeyRound,
  Link2,
  ListChecks,
  Phone,
  Plus,
  RefreshCw,
  Smartphone,
  Unplug,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { PageControls } from "@/components/ui/page-controls";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { WhatsappWizard } from "./whatsapp-wizard";
import {
  salvyStatus,
  metaLink,
  type SalvyLine,
  type SalvyPage,
} from "@/lib/salvy";

const endpoint = "/api/settings/salvy";
const card = "rounded-2xl border bg-card p-4 space-y-4 sm:p-5 min-w-0";
const lineLabels = {
  ready: "Conectar WhatsApp",
  reconnect: "Reconectar",
  conflict: "Outro número conectado à Meta",
  simulation: "Simulação",
  connected: "WhatsApp conectado",
  invalid: "Indisponível",
};
type Choice = "reviewed" | "disconnect" | "provision" | "connect" | "demo";
const dialogs = {
  reviewed: [
    "Pedido conferido",
    "Já conferi na Salvy",
    "Ao liberar a fila você poderá fazer outro pedido. Confirme antes no painel Salvy se o número anterior foi criado para evitar duplicidade.",
  ],
  provision: [
    "Criar número virtual?",
    "Criar número",
    "O número fica disponível para validação. A validação em um aplicativo pode iniciar a cobrança da Salvy conforme seu contrato.",
  ],
  disconnect: [
    "Remover conexão?",
    "Remover conexão",
    "Apaga a chave deste CRM. Os números e cobranças na Salvy e a conexão do WhatsApp permanecem como estão.",
  ],
} as const;

async function send(body: object) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const reply = await res.json().catch(() => null);
  if (!res.ok || !reply)
    throw new Error(
      reply?.error?.message ||
        "Não foi possível confirmar a operação. Atualize a lista.",
    );
  return reply as { created?: SalvyLine };
}

export function SalvyPanel() {
  const [state, setState] = useState<SalvyPage>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [confirm, setConfirm] = useState<keyof typeof dialogs>();
  const [selected, setSelected] = useState<SalvyLine>();
  const [created, setCreated] = useState<SalvyLine>();
  const target = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected?.id) target.current?.scrollIntoView({ block: "start" });
  }, [selected?.id]);
  const serial = useRef(0);
  const lock = useRef(false);
  const conn = state?.connection;
  const list = state?.directory;
  const demo = conn?.mode !== "prod";
  const hasArea = !!state?.codes?.includes(Number(area));
  const lines = list
    ? [
        ...(created &&
        list.page === 1 &&
        !list.lines.some((l) => l.id === created.id)
          ? [created]
          : []),
        ...list.lines,
      ]
    : [];
  async function refresh(page = 1, signal?: AbortSignal) {
    const token = ++serial.current;
    setBusy(true);
    try {
      const res = await fetch(endpoint + "?page=" + page, {
        cache: "no-store",
        signal,
      });
      if (!res.ok) throw new Error();
      const data: SalvyPage = await res.json();
      if (signal?.aborted || token !== serial.current) return;
      setState(data);
      setSelected((prev) => {
        const next =
          prev && data.directory?.lines.find((l) => l.id === prev.id);
        if (!next || !data.connection) return undefined;
        const status = metaLink(next, data.connection);
        return status === "conflict" || status === "invalid" ? undefined : next;
      });
      setCreated((prev) =>
        data.directory?.lines.some((l) => l.id === prev?.id) ||
        !data.connection ||
        !data.directory
          ? undefined
          : prev,
      );
      setArea((old) =>
        data.codes?.includes(Number(old)) ? old : String(data.codes?.[0] ?? ""),
      );
    } catch {
      if (!signal?.aborted && token === serial.current) {
        setError("Não foi possível carregar a conexão. Tente atualizar.");
        setState(undefined);
      }
    } finally {
      if (!signal?.aborted && token === serial.current) setBusy(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void refresh(1, controller.signal);
    return () => controller.abort();
  }, []);
  async function perform(action: Choice) {
    if (lock.current || busy) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNote("");
    try {
      const reply = await send(
        action === "connect"
          ? { action, key: key.trim() }
          : action === "demo"
            ? { action }
            : {
                action,
                revision: conn?.revision,
                confirm: true,
                ...(action === "provision"
                  ? { areaCode: Number(area), name: name.trim() }
                  : {}),
              },
      );
      setKey("");
      setName("");
      setSelected(undefined);
      setCreated(reply.created);
      setNote(
        {
          demo: "Demonstração local iniciada. Nenhuma solicitação externa será feita.",
          connect: "Chave validada e salva.",
          disconnect: "Conexão removida deste CRM.",
          reviewed: "Conferência registrada.",
          provision: demo
            ? "Número de teste disponível."
            : "Número solicitado. Confira a situação abaixo.",
        }[action],
      );
    } catch (e) {
      setError(
        e instanceof Error && !(e instanceof TypeError)
          ? e.message
          : "Conexão interrompida. Confira os números antes de tentar novamente.",
      );
    } finally {
      setConfirm(undefined);
      await refresh();
      lock.current = false;
    }
  }
  async function copy(number: string) {
    try {
      await navigator.clipboard.writeText(number);
      setNote("Número copiado.");
    } catch {
      setError("Selecione e copie o número manualmente.");
    }
  }
  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        icon={Smartphone}
        title="Números Salvy"
        description="Solicite uma linha virtual e acompanhe a conexão com o WhatsApp oficial."
        actions={
          <>
            <Link
              className={buttonVariants({ variant: "outline", size: "sm" })}
              href="/settings/whatsapp"
            >
              <ArrowLeft size={15} />
              WhatsApp oficial
            </Link>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setError("");
                setNote("");
                void refresh(list?.page);
              }}
            >
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
              Atualizar
            </Button>
          </>
        }
      />
      {error && (
        <p
          role="alert"
          className="rounded-xl border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text"
        >
          {error}
        </p>
      )}
      {note && (
        <p
          role="status"
          className="rounded-xl bg-brand-tint p-3 text-sm text-brand-text"
        >
          {note}
        </p>
      )}
      {!state && busy && <p role="status">Consultando conexão…</p>}
      {state && !conn && (
        <div className="grid gap-4 xl:grid-cols-2">
          <form
            className={card}
            onSubmit={(e) => {
              e.preventDefault();
              void perform("connect");
            }}
          >
            <h2 className="flex items-center gap-2 font-semibold">
              <KeyRound size={18} className="text-brand-text" />
              Conectar à Salvy
            </h2>
            <p className="text-sm leading-relaxed text-text-2">
              Use uma chave da empresa com permissão para consultar linhas e
              criar números virtuais. A chave fica criptografada no CRM.
            </p>
            <label className="block space-y-2 text-sm font-semibold">
              Chave da empresa
              <Input
                type="password"
                autoComplete="off"
                placeholder={
                  state.local ? "salvy_test_…" : "Chave de API da Salvy"
                }
                value={key}
                maxLength={420}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            {state.local && (
              <p className="text-xs text-text-2">
                Neste simulador, use uma chave de teste ou explore a
                demonstração sem chave.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button disabled={!key.trim() || busy} type="submit">
                <Link2 size={16} />
                Validar e conectar
              </Button>
              {state.local && (
                <Button
                  variant="outline"
                  type="button"
                  disabled={busy}
                  onClick={() => void perform("demo")}
                >
                  Usar demonstração
                </Button>
              )}
            </div>
          </form>
          <section className={card}>
            <h2 className="flex items-center gap-2 font-semibold">
              <ListChecks size={18} className="text-brand-text" />
              Como funciona
            </h2>
            <ol className="space-y-3 text-sm leading-relaxed">
              {[
                "Conecte a conta para consultar as linhas virtuais da sua empresa.",
                "Escolha um número disponível ou solicite um novo pelo DDD.",
                "Valide o número com a Meta. A validação pode iniciar a cobrança pela Salvy.",
              ].map((text, i) => (
                <li key={i} className="flex gap-3">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-semibold text-brand-text">
                    {i + 1}
                  </span>
                  {text}
                </li>
              ))}
            </ol>
            <a
              className="inline-flex text-sm font-semibold text-brand-text"
              href="https://docs.salvy.com.br/api-reference/v3/api-keys"
              target="_blank"
              rel="noreferrer"
            >
              Como obter uma chave da Salvy ↗
            </a>
          </section>
        </div>
      )}
      {state && conn && (
        <>
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-card p-4">
            <div className="space-y-1">
              <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                Salvy{" "}
                <span className="rounded-lg bg-brand-tint px-2 py-1 text-xs text-brand-text">
                  {
                    {
                      demo: "Demonstração local",
                      test: "Teste",
                      prod: "Produção",
                    }[conn.mode]
                  }
                </span>
                {conn.last4 && (
                  <span className="text-sm font-normal text-text-2">
                    •••• {conn.last4}
                  </span>
                )}
              </h2>
              <p className="text-sm text-text-2">
                {demo
                  ? "O número de teste não conecta ao WhatsApp real."
                  : conn.meta
                    ? "WhatsApp oficial do CRM · " +
                      (conn.meta.phone || "Número sem identificação")
                    : "Você ainda não conectou um número à Meta."}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy || !!conn.pending}
              onClick={() => setConfirm("disconnect")}
            >
              <Unplug size={15} />
              Desconectar
            </Button>
          </section>
          {state.warning && (
            <p role="alert" className="text-sm text-danger-text">
              {state.warning}
            </p>
          )}
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,32%)]">
            <section className={card}>
              <h2 className="flex items-center gap-2 font-semibold">
                <Phone size={17} className="text-brand-text" />
                Números virtuais
              </h2>
              {list && !lines.length && (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-text-2">
                  Nenhum número nesta página. Escolha um DDD para solicitar sua
                  linha.
                </div>
              )}
              {lines.map((line) => {
                const status = metaLink(line, conn);
                return (
                  <div
                    key={line.id}
                    className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="break-words text-sm">
                          {line.name}
                        </strong>
                        <span className="rounded-lg bg-subtle px-2 py-1 text-xs">
                          {salvyStatus[line.status]}
                        </span>
                      </div>
                      {line.number && (
                        <button
                          className="inline-flex items-center gap-2 text-sm font-medium text-brand-text"
                          onClick={() => void copy(line.number)}
                          title="Copiar número"
                        >
                          {line.number}
                          <Copy size={14} />
                        </button>
                      )}
                    </div>
                    {status === "ready" || status === "reconnect" ? (
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => setSelected(line)}
                      >
                        {lineLabels[status]}
                      </Button>
                    ) : (
                      <span className="flex items-center gap-1.5 text-xs text-text-2">
                        {status === "connected" && (
                          <Check size={15} className="text-brand-text" />
                        )}
                        {lineLabels[status]}
                      </span>
                    )}
                  </div>
                );
              })}
              {list && list.pages > 1 && (
                <PageControls
                  label="Páginas de números"
                  page={list.page}
                  pages={list.pages}
                  previous={
                    <button
                      type="button"
                      disabled={busy || list.page === 1}
                      onClick={() => void refresh(list.page - 1)}
                    >
                      <ChevronLeft />
                      <span>Anterior</span>
                    </button>
                  }
                  next={
                    <button
                      type="button"
                      disabled={busy || list.page >= list.pages}
                      onClick={() => void refresh(list.page + 1)}
                    >
                      <span>Próxima</span>
                      <ChevronRight />
                    </button>
                  }
                />
              )}
            </section>
            {conn.pending ? (
              <section className={card}>
                <h2 className="font-semibold">Confira o pedido</h2>
                <p className="break-words text-sm">
                  {conn.pending.name} · DDD {conn.pending.areaCode}
                </p>
                <p className="text-sm text-text-2">
                  A confirmação ainda não chegou. Confira a lista na Salvy antes
                  de liberar novos pedidos.
                </p>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => setConfirm("reviewed")}
                >
                  Conferi na Salvy
                </Button>
              </section>
            ) : (
              <form
                className={card}
                onSubmit={(e) => {
                  e.preventDefault();
                  setConfirm("provision");
                }}
              >
                <h2 className="flex items-center gap-2 font-semibold">
                  <Plus size={17} className="text-brand-text" />
                  Novo número
                </h2>
                <label className="block space-y-1 text-sm">
                  Nome da linha
                  <Input
                    placeholder="Ex. Comercial"
                    required
                    minLength={2}
                    maxLength={60}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label className="block space-y-1 text-sm">
                  DDD disponível
                  <select
                    className="mt-1 block h-10 w-full rounded-xl border bg-background px-3"
                    value={area}
                    onChange={(e) => setArea(e.target.value)}
                    disabled={!state.codes?.length}
                  >
                    {!state.codes?.length && (
                      <option value="">Nenhum DDD disponível</option>
                    )}
                    {state.codes?.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="text-xs leading-relaxed text-text-2">
                  {demo
                    ? "O ambiente de teste oferece um número de exemplo no DDD 41."
                    : "A validação em um aplicativo pode iniciar a cobrança da linha pela Salvy."}
                </p>
                <Button
                  className="w-full"
                  type="submit"
                  disabled={busy || !list || !hasArea || name.trim().length < 2}
                >
                  {demo ? "Simular pedido" : "Revisar pedido"}
                </Button>
              </form>
            )}
          </div>
          {selected && conn.mode === "prod" && (
            <section ref={target} className={card}>
              <h2 className="font-semibold">
                {metaLink(selected, conn) === "connected"
                  ? "WhatsApp conectado"
                  : "Valide o número com a Meta"}{" "}
                · {selected.number}
              </h2>
              <p className="text-sm text-text-2">
                Use o mesmo número no cadastro. Complete a verificação na Meta e
                atualize a lista para conferir a conexão.
              </p>
              <WhatsappWizard onChange={() => void refresh(list?.page)} />
            </section>
          )}
        </>
      )}
      {confirm && (
        <ConfirmActionDialog
          title={dialogs[confirm][0]}
          confirmLabel={dialogs[confirm][1]}
          icon={confirm === "disconnect" ? Unplug : Smartphone}
          confirmVariant={confirm === "disconnect" ? "destructive" : "default"}
          subject={
            confirm === "provision" ? name.trim() + " · DDD " + area : undefined
          }
          busy={busy}
          onClose={() => setConfirm(undefined)}
          onConfirm={() => perform(confirm)}
        >
          {confirm === "provision" && demo
            ? "Simulação no ambiente de teste. Não cria uma linha real nem inicia uma cobrança."
            : dialogs[confirm][2]}
        </ConfirmActionDialog>
      )}
    </div>
  );
}
