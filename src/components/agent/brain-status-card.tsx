"use client";

import { AlertTriangle, ArrowUpRight, Cable, Info, Power, Send, type LucideIcon } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  despachoFallando,
  externalBrainName,
  externalDown,
  haceCuanto,
  type BrainDispatchDto,
  type BrainHealthDto,
  type BrainRelayDto,
  type BrainStatusDto,
} from "@/lib/brain-status";
import { GUIA_DEL_PAR_URL } from "@/lib/guia-del-par";
import { cn } from "@/lib/utils";

/**
 * «Quién responde a tus clientes»: arriba de la pantalla del Agente.
 *
 * 036 — Vocero no trae agente: contesta el cerebro que se conecta al lado
 * (Nea u otro) y solo si el interruptor de esta página está encendido (el CRM
 * le despacha). Sin cerebro, Vocero es una bandeja manual: el aviso
 * `sin_cerebro` informa, no alarma. Con cerebro y el interruptor apagado,
 * `apagado` sí avisa: nadie contesta en automático.
 */

type Tone = "ok" | "warn" | "off";
type RowView = { tone: Tone; headline: string; detail: string | null };

const DOT: Record<Tone, string> = {
  ok: "bg-success",
  warn: "bg-warning",
  off: "bg-border-strong",
};

export function BrainStatusCard({
  status,
  now = Date.now(),
}: {
  status: BrainStatusDto;
  now?: number;
}) {
  const lastSeenAt = status.external.lastSeenAt;

  return (
    <Card className="rounded-2xl border-border shadow-none" data-brain-card data-warning={status.warning ?? "ninguno"}>
      <CardHeader className="pb-4">
        <CardTitle>Quem responde aos clientes</CardTitle>
        <CardDescription>
          A Elo ou outro agente conectado ao CRM responde quando o atendimento automático está ativado. Você também pode atender pela caixa de entrada.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {status.warning === "sin_cerebro" && (
          <Callout tone="info" icon={Info} title="Nenhum agente conectado">
            Você pode atender seus clientes pela caixa de entrada. Para ativar as respostas de um agente, instale-o junto ao CRM e configure <Env>BRAIN_DISPATCH_URL</Env> e <Env>BOT_API_KEY</Env> no ambiente.{" "}
            <a
              href={GUIA_DEL_PAR_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium text-brand-text underline underline-offset-2 hover:text-brand"
            >
              Como conectar
              <ArrowUpRight aria-hidden className="h-3.5 w-3.5" strokeWidth={1.8} />
            </a>
          </Callout>
        )}
        {status.warning === "apagado" && (
          <Callout tone="warning" icon={AlertTriangle} title="O agente está conectado e desativado">
            Ative o agente acima para que ele responda. Enquanto isso, as mensagens aguardam atendimento na caixa de entrada.
          </Callout>
        )}

        <dl className="divide-y rounded-md border">
          <BrainRow
            id="external"
            icon={Cable}
            label="Seu agente"
            hint="Agente conectado pela API do CRM."
            view={externalView(status, now)}
          />
          {(status.dispatch.host !== null || status.dispatch.problem !== null) && (
            <BrainRow
              id="dispatch"
              icon={Send}
              label="Envio de mensagens ao agente"
              hint="O CRM encaminha cada interação ao agente e recebe os webhooks."
              view={dispatchView(status.dispatch, now)}
            />
          )}
          <BrainRow
            id="switch"
            icon={Power}
            label="Ativação do agente"
            hint="Quando ativado, o CRM encaminha as mensagens ao agente."
            view={switchView(status)}
          />
        </dl>

        {lastSeenAt && (
          <p className="text-[11px] text-text-3">
            A última chamada do agente é contada a partir da última inicialização do CRM.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function switchView(s: BrainStatusDto): RowView {
  const headline = s.enabled ? "Ativado" : "Desativado";
  if (!s.dispatch.active) {
    return {
      tone: "off",
      headline,
      detail: "Conecte o agente para ativar o encaminhamento de mensagens.",
    };
  }
  if (!s.enabled) {
    return { tone: "warn", headline, detail: "O encaminhamento ao agente está desativado. As mensagens aguardam atendimento manual." };
  }
  if (externalDown(s)) {
    return { tone: "warn", headline, detail: "O agente está offline. As respostas automáticas serão retomadas quando ele voltar." };
  }
  return { tone: "ok", headline, detail: "O CRM encaminha cada mensagem ao agente." };
}

function externalView(s: BrainStatusDto, now: number): RowView {
  const { keyConfigured, lastSeenAt, active, health } = s.external;
  const llamada = lastSeenAt
    ? `última chamada ${haceCuanto(lastSeenAt, now)}`
    : "nenhuma chamada desde a última inicialização";

  if (health?.reachable) {
    const name = externalBrainName(s);
    const parts = [
      name,
      "online",
      health.version && versionLabel(health.version),
      health.mode && `modo ${health.mode === "estándar" ? "padrão" : health.mode}`,
      health.relay && relayLabel(health.relay),
    ].filter(Boolean);
    return keyConfigured
      ? { tone: "ok", headline: capitalize(parts.join(" · ")), detail: `${capitalize(llamada)}.` }
      : {
          tone: "warn",
          headline: capitalize(parts.join(" · ")),
          detail: "Falta configurar BOT_API_KEY para o agente responder pela API.",
        };
  }
  if (health?.problem === "config") {
    return {
      tone: "warn",
      headline: "Não foi possível consultar o status",
      detail: `BRAIN_HEALTH_URL deve ser uma URL HTTP ou HTTPS válida, como http://nea:8000/health. Corrija o endereço e implante o CRM novamente.${
        keyConfigured ? ` ${capitalize(llamada)}.` : ""
      }`,
    };
  }
  if (health) {
    const name = externalBrainName(s);
    return {
      tone: "warn",
      headline: capitalize(`${name ? `${name} · ` : ""}offline`),
      detail: `${health.host} ${problemLabel(health)}.${
        keyConfigured ? ` ${capitalize(llamada)}.` : ""
      }`,
    };
  }
  if (keyConfigured) {
    return { tone: active ? "ok" : "off", headline: `Chave configurada · ${llamada}`, detail: null };
  }
  return { tone: "off", headline: "Nenhum agente conectado", detail: null };
}

function dispatchView(d: BrainDispatchDto, now: number): RowView {
  const mientras = "As respostas automáticas estão pausadas.";
  if (d.problem === "url") {
    return {
      tone: "warn",
      headline: "Não foi possível encaminhar ao agente",
      detail: `BRAIN_DISPATCH_URL deve ser uma URL HTTP ou HTTPS válida, sem usuário e senha, como http://nea:8000/vocero/dispatch. Corrija o endereço e implante o CRM novamente. ${mientras}`,
    };
  }
  if (d.problem === "sin_llave") {
    return {
      tone: "warn",
      headline: "Não foi possível encaminhar ao agente",
      detail: `Configure BOT_API_KEY com pelo menos 16 caracteres. Ela assina o envio de cada interação e permite que o agente responda. ${mientras}`,
    };
  }
  const espera =
    d.pending > 0
      ? ` ${d.pending === 1 ? "1 interação pendente" : `${d.pending} interações pendentes`}.`
      : "";
  if (d.lastFailure && despachoFallando(d)) {
    return {
      tone: "warn",
      headline: `Ativo · ${d.host} · a última interação não foi entregue`,
      detail: `${capitalize(d.lastFailure.detail)} (${haceCuanto(d.lastFailure.at, now)}). Após três tentativas, a conversa é encaminhada para atendimento humano.${espera}`,
    };
  }
  return {
    tone: "ok",
    headline: `Ativo · ${d.host}`,
    detail: d.lastDeliveredAt
      ? `Última interação entregue ${haceCuanto(d.lastDeliveredAt, now)}.${espera}`
      : `Nenhuma interação enviada.${espera}`,
  };
}

function versionLabel(v: string): string {
  return /^v/i.test(v) ? v : `v${v}`;
}

function relayLabel(r: BrainRelayDto): string | null {
  if (r.pendientes === null) return null;
  const base = r.pendientes === 1 ? "1 mensagem para encaminhar" : `${r.pendientes} mensagens para encaminhar`;
  if (r.pendientes > 0 && r.masViejoSegundos !== null && r.masViejoSegundos >= 60) {
    return `${base} (a mais antiga aguarda há ${Math.floor(r.masViejoSegundos / 60)} min)`;
  }
  return base;
}

function problemLabel(h: BrainHealthDto): string {
  switch (h.problem) {
    case "timeout":
      return "não respondeu em 2 s";
    case "status":
      return `respondeu ${h.httpStatus ?? "com erro"}`;
    case "redirect":
      return "respondeu com um redirecionamento";
    case "invalid":
      return "respondeu sem informar o status";
    default:
      return "recusou a conexão";
  }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function BrainRow({
  id,
  icon: Icon,
  label,
  hint,
  view,
}: {
  id: string;
  icon: LucideIcon;
  label: string;
  hint: string;
  view: RowView;
}) {
  return (
    <div
      data-brain-row={id}
      data-tone={view.tone}
      className="grid gap-1.5 p-3 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:gap-4 sm:p-4"
    >
      <dt className="flex items-start gap-2.5">
        <Icon aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-text-3" strokeWidth={1.7} />
        <div className="min-w-0">
          <p className="text-sm font-medium">{label}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      </dt>
      <dd className="flex min-w-0 items-start gap-2 pl-[26px] sm:pl-0">
        <span aria-hidden className={cn("mt-[7px] h-2 w-2 shrink-0 rounded-full", DOT[view.tone])} />
        <div className="min-w-0">
          <p className="break-words text-sm">{view.headline}</p>
          {view.detail && (
            <p className="mt-0.5 break-words text-xs text-muted-foreground">{view.detail}</p>
          )}
        </div>
      </dd>
    </div>
  );
}

function Callout({
  tone,
  icon: Icon,
  title,
  children,
}: {
  tone: "info" | "warning";
  icon: LucideIcon;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      data-callout={tone}
      className={cn(
        "flex items-start gap-2.5 rounded-md border p-3",
        // Informativo en gris: una bandeja manual es un producto válido, no
        // un error que haya que corregir.
        tone === "info"
          ? "bg-subtle text-foreground"
          : "border-warning-soft bg-warning-tint text-warning-text"
      )}
    >
      <Icon
        aria-hidden
        className={cn("mt-0.5 h-4 w-4 shrink-0", tone === "info" && "text-text-3")}
        strokeWidth={1.8}
      />
      <div className="min-w-0 text-sm">
        <p className="font-semibold">{title}</p>
        <p className={cn("mt-0.5 leading-relaxed", tone === "info" && "text-text-2")}>{children}</p>
      </div>
    </div>
  );
}

/** El nombre de una variable, entero: partido a media palabra en el móvil no
 *  se puede copiar ni reconocer. */
function Env({ children }: { children: React.ReactNode }) {
  return <code className="whitespace-nowrap font-mono text-[0.92em]">{children}</code>;
}
