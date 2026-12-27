"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { ConnectionPanel, Fact } from "./connection-panel";
import { Activity, Plus, SlidersHorizontal, CheckCircle2, Copy, RefreshCw } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CardContent, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";
import { wameSettingsHref } from "@/lib/settings-navigation";
import { cn } from "@/lib/utils";

/**
 * 023 — Ajustes → Canales → Estado.
 *
 * Una fila por canal encendido con las tres cosas que alguien pregunta cuando
 * «no me llegan los mensajes»: ¿está conectado?, ¿cuándo entró el último? y,
 * si llega por Zernio, ¿siguen bien la cuenta y el webhook? La salud se le
 * pregunta a Zernio al abrir la pantalla; nada de esto se guarda.
 */

type Level = "ok" | "warn" | "error";
type Health = { level: Level; message: string };

type Row = {
  accountKey?: string;
  channel: Channel;
  connected: boolean;
  source: "meta" | "zernio" | "uazapi" | "wame" | null;
  account: string | null;
  status: "connected" | "reconnect_required" | null;
  lastInboundAt: string | null;
  health: {
    account: Health;
    webhook: Health & { lastFiredAt: string | null; failureCount: number };
  } | null;
};

const SETTINGS_HREF: Record<Channel, string> = {
  whatsapp: "/settings/whatsapp",
  instagram: "/settings/instagram",
  messenger: "/settings/messenger",
  tiktok: "/settings/tiktok",
  telegram: "/settings/wame",
};

const PROVIDERS = { wame: "WAME", uazapi: "Uazapi", zernio: "Zernio", meta: "Meta" };

function channelHref(row: Row) {
  if (row.source === "wame") return wameSettingsHref(row.accountKey);
  if (row.source === "uazapi") return "/settings/modules/uazapi";
  return SETTINGS_HREF[row.channel];
}

const DOT: Record<Level, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  error: "bg-destructive",
};

/** «hace 5 min», «hace 3 h», «hace 2 días». */
function hace(iso: string, now: number): string {
  const min = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (min < 1) return "agora mesmo";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

function fecha(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" });
}

export function ChannelsClient({ central = false, wame = null }: { central?: boolean; wame?: "read" | "manage" | null }) {
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [webhookUrl, setWebhookUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // La hora se fija al cargar: leer el reloj durante el render hace que el
  // servidor y el navegador pinten textos distintos.
  const [now, setNow] = useState(0);

  const refetch = useCallback(async () => {
    setLoading(true);
    const data = await fetch("/api/settings/channels")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    setLoading(false);
    setNow(Date.now());
    if (!data) {
      setFailed(true);
      return;
    }
    setFailed(false);
    setRows(data.channels);
    setCanManage(Boolean(data.canManage));
  }, []);

  useEffect(() => {
    void refetch();
    // La URL para quien prefiera crear el webhook a mano en Zernio: cualquiera
    // de las tres sirve, porque el CRM reparte por red.
    void fetch("/api/settings/webhook")
      .then((r) => (r.ok ? r.json() : null))
      .then((w) => setWebhookUrl(w?.instagramUrl ?? w?.messengerUrl ?? w?.tiktokUrl ?? null))
      .catch(() => null);
  }, [refetch]);

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // sin portapapeles (contexto no seguro): el texto sigue visible
    }
  }

  async function repair() {
    setRepairing(true);
    setNotice(null);
    const res = await fetch("/api/settings/channels", { method: "POST" }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as {
      created?: boolean;
      accounts?: number;
      error?: { message?: string };
    } | null;
    setRepairing(false);
    if (!res?.ok) {
      setNotice({
        ok: false,
        text: data?.error?.message ?? "Não foi possível registrar o webhook. Tente novamente.",
      });
      return;
    }
    const cuentas = data?.accounts === 1 ? "sua conta conectada" : `suas ${data?.accounts} contas conectadas`;
    setNotice({
      ok: true,
      text: data?.created
        ? `Webhook registrado no Zernio para ${cuentas}.`
        : `Webhook atualizado no Zernio para ${cuentas}.`,
    });
    void refetch();
  }

  if (!rows) {
    return (
      <p className="text-sm text-muted-foreground">
        {failed ? "Não foi possível carregar o status dos canais." : "Carregando…"}
      </p>
    );
  }

  const porZernio = rows.filter((r) => r.source === "zernio");
  const webhookMal = porZernio.some((r) => r.health && r.health.webhook.level === "error");

  const active = rows.filter((r) =>
    r.source === "wame" ? wame : r.connected || r.status === "reconnect_required",
  );
  const filtered = active.filter((r) =>
    [CHANNEL_LABEL[r.channel], r.account, r.source]
      .join(" ")
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  return (
    <div className="space-y-5">
      <PageHeader
        icon={Activity}
        title="Canais de atendimento"
        description="Acompanhe as contas conectadas e a última mensagem de cada canal."
        actions={
          <>
            <Button variant="outline" disabled={loading} onClick={() => void refetch()}>
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
              Atualizar
            </Button>
            {wame === "manage" && (
              <Link className={buttonVariants({ variant: central ? "outline" : "default" })} href="/settings/wame">
                <Plus size={16} aria-hidden />
                Conectar via WAME
              </Link>
            )}
            {central && (
              <Link className={buttonVariants()} href="/settings/zernio">
                <Plus size={16} />
                Conectar via Zernio
              </Link>
            )}
          </>
        }
      />
      {failed && <p role="alert">Não foi possível atualizar. Exibindo o último status disponível.</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-bold">
          Contas configuradas <Badge variant="secondary">{filtered.length}</Badge>
        </h2>
        <Input
          type="search"
          aria-label="Buscar conta"
          placeholder="Buscar conta"
          style={{ maxWidth: "20rem" }}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {!filtered.length && (
        <p className="rounded-xl border bg-card p-5 text-sm">
          {search ? "Nenhuma conta encontrada." : "Nenhuma conta configurada."}
        </p>
      )}
      {filtered.map((r) => (
        <ConnectionPanel
          key={r.channel + ":" + (r.accountKey ?? r.source)}
          channel={r.channel}
          name={CHANNEL_LABEL[r.channel]}
          badge={<Estado row={r} />}
          info={
            <>
              <Fact label="Conta">
                {r.account ?? "Sem nome"}
                <p className="text-xs font-normal text-text-2">
                  {PROVIDERS[r.source ?? "meta"]}
                </p>
              </Fact>
              <Fact label={r.channel === "whatsapp" ? "Última no canal" : "Última mensagem"}>
                {r.lastInboundAt ? (
                  <span title={fecha(r.lastInboundAt)}>{hace(r.lastInboundAt, now)}</span>
                ) : (
                  "Nenhuma mensagem"
                )}
              </Fact>
            </>
          }
          actions={
            r.source === "wame" && wame !== "manage" ? <Badge variant="secondary">Somente leitura</Badge> :
            <Link href={channelHref(r)}>
              <SlidersHorizontal size={15} />
              Configurar
            </Link>
          }
        >
          {r.health ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Fact label="Conta no Zernio">
                <Salud health={r.health.account} />
              </Fact>
              <Fact label="Webhook do Zernio">
                <Salud health={r.health.webhook} />
                {r.health.webhook.lastFiredAt && (
                  <p className="text-xs font-normal">
                    Última notificação {hace(r.health.webhook.lastFiredAt, now)}
                  </p>
                )}
              </Fact>
            </div>
          ) : (
            <Fact label="Última mensagem no canal">
              {r.lastInboundAt ? fecha(r.lastInboundAt) : "Nenhuma mensagem"}
            </Fact>
          )}
        </ConnectionPanel>
      ))}
      {porZernio.length > 0 && (
        <details className="rounded-2xl border bg-card p-4" open={webhookMal || !!notice}>
          <summary className="cursor-pointer font-semibold">Webhook do Zernio</summary>
          <div className="py-3">
            <CardDescription>
              O CRM registra o webhook no Zernio ao conectar o canal. Ele recebe mensagens, reações e, quando habilitados, comentários das contas conectadas. Se a entrega parar, você pode
              reparar a configuração aqui.
            </CardDescription>
          </div>
          <CardContent className="space-y-3 px-0 pb-0 sm:px-0 sm:pb-0">
            {canManage ? (
              <Button
                variant={webhookMal ? "default" : "outline"}
                disabled={repairing}
                onClick={() => void repair()}
              >
                {repairing
                  ? "Consultando o Zernio…"
                  : webhookMal
                    ? "Reparar webhook no Zernio"
                    : "Registrar webhook novamente"}
              </Button>
            ) : (
              <p className="text-sm text-text-2">Somente o proprietário pode alterar o webhook.</p>
            )}
            {notice && (
              <p
                role="status"
                className={cn("text-sm", notice.ok ? "text-success-text" : "text-destructive")}
              >
                {notice.text}
              </p>
            )}
            {webhookUrl && (
              <details className="text-sm">
                <summary className="cursor-pointer text-xs font-semibold text-text-2">
                  Criar manualmente no Zernio
                </summary>
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-text-2">
                    Em Zernio → Webhooks, cadastre esta URL para <code>message.received</code>, <code>reaction.received</code> e <code>comment.received</code> e
                    selecione suas contas. O CRM lê o segredo de assinatura diretamente no Zernio.
                  </p>
                  <div className="flex gap-2">
                    <Input readOnly value={webhookUrl} className="font-mono text-xs" />
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label="Copiar URL"
                      onClick={() => void copy(webhookUrl)}
                    >
                      {copied ? <CheckCircle2 className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>
              </details>
            )}
          </CardContent>
        </details>
      )}
    </div>
  );
}

/**
 * El distintivo dice lo peor que le pasa al canal: «Conectado» en verde encima
 * de una cuenta que Zernio pide reconectar sería la pantalla mintiendo.
 */
function Estado({ row }: { row: Row }) {
  if (row.status === "reconnect_required") {
    return <Badge variant="destructive">Reconexão necessária</Badge>;
  }
  if (row.source === "wame" && !row.lastInboundAt) return <Badge variant="warning">Aguardando teste</Badge>;
  if (!row.connected) return <Badge variant="secondary">Desconectado</Badge>;
  const niveles = row.health ? [row.health.account.level, row.health.webhook.level] : [];
  if (niveles.includes("error")) return <Badge variant="destructive">Com problemas</Badge>;
  if (niveles.includes("warn")) return <Badge variant="warning">Revisar</Badge>;
  return <Badge variant="success">Conectada</Badge>;
}

function Salud({ health }: { health: Health }) {
  return (
    <span className="inline-flex items-start gap-2">
      <span aria-hidden className={cn("mt-[0.45em] h-2 w-2 shrink-0 rounded-full", DOT[health.level])} />
      <span>{health.message}</span>
    </span>
  );
}
