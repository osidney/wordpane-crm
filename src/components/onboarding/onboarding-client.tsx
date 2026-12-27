"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { WhatsApp } from "@/components/channel-icons";
import { Settings2, Share2, Layers, ArrowRight, ArrowUpRight, Bot, CalendarDays, Check, CircleCheck, Cpu, Inbox, ListChecks, Plug, Power } from "lucide-react";
import type { Guide, GuideStep } from "@/server/onboarding/guide";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

const stepIcons = {
  agent: Bot,
  ai: Cpu,
  whatsapp: WhatsApp,
  brain: Plug,
  calendar: CalendarDays,
} as const;

/**
 * La primera pantalla (issue #86): los pasos con su avance y, al final, el
 * botón que enciende el agente. Todo lo que afirma viene del servidor
 * (`guide`); aquí solo se pinta y se enciende.
 *
 * 036 — «Conecta tu agente» es opcional y lleva a una guía externa (el
 * cerebro se conecta en el entorno, no en una pantalla). Sin agente conectado
 * la tarjeta final no ofrece encender nada: WordPane CRM es una bandeja manual.
 */
export function OnboardingClient({
  guide,
  studio = false,
  agentName,
}: {
  guide: Guide;
  studio?: boolean;
  agentName: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const total = guide.steps.length;
  const done = guide.steps.filter((s) => s.done).length;
  const percent = total ? Math.round(done / total * 100) : 0;
  // Los obligatorios primero: el opcional solo es «el que toca» cuando ya no
  // falta nada más.
  const current =
    guide.steps.find((s) => !s.done && !s.optional)?.key ??
    guide.steps.find((s) => !s.done)?.key ??
    null;
  const guiaDelPar = guide.steps.find((s) => s.key === "brain")?.href ?? null;
  // Antes del paso 1 el nombre es el de fábrica («Asistente») y se lee como
  // una palabra suelta, no como el nombre de alguien: se dice «tu agente».
  const agentReady = guide.steps.find((s) => s.key === "agent")?.done ?? false;
  const agente = (agentReady && agentName) || "seu agente";

  async function encender() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/agent/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    }).catch(() => null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(
        data?.error?.message ?? "Não foi possível ativar o agente. Tente novamente."
      );
      setBusy(false);
      return;
    }
    router.refresh();
    setBusy(false);
  }

  return (
    <div className="h-full overflow-y-auto bg-[var(--wp-canvas)]">
      <div className="mx-auto wp-module-body space-y-3 sm:space-y-4">
        <PageHeader
          variant="featured"
          title="Guia de início"
          icon={ListChecks}
          description="Prepare o atendimento, conecte seus canais e configure os agentes de IA."
          actions={<Link href="/settings" className={buttonVariants({ variant: "outline", size: "sm" })}><Settings2 size={16} />Configurações</Link>}
        />

        <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-start">
          <div className="contents lg:flex lg:w-[clamp(17rem,27%,23rem)] lg:shrink-0 lg:flex-col lg:gap-4">
            <section aria-label="Progresso do atendimento" className="crm-card order-1 rounded-2xl border border-brand-soft bg-card p-3 sm:p-5">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text"><ListChecks aria-hidden className="size-4" /></span> Progresso do atendimento
              </div>
              <p className="mb-2 mt-3 flex items-baseline gap-2">
                <strong className="text-2xl font-semibold leading-none tracking-tight tabular-nums">{done}</strong>
                <span className="text-sm">de {total} etapas</span>
                <strong className="ml-auto text-lg text-brand-text">{percent}%</strong>
              </p>
              <div
                role="progressbar"
                aria-label="Etapas concluídas"
                aria-valuemin={0}
                aria-valuemax={total}
                aria-valuenow={done}
                className="h-2 overflow-hidden rounded-full bg-subtle"
              >
                <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
              </div>
              {guide.complete && (
                <p className="mt-3 flex items-center gap-2 text-xs font-medium">
                  <CircleCheck aria-hidden className="h-4 w-4" />
                  {done === total ? "Configuração concluída" : "Etapas obrigatórias concluídas"}
                </p>
              )}
            </section>

            <section className="order-3 rounded-2xl border bg-card p-3 [overflow-wrap:anywhere] sm:p-5">
              {guide.enabled && guide.brainConnected ? (
                <>
                  <h2 className="font-semibold">
                    {agentReady && agentName
                      ? `${agentName} está ativado`
                      : "Seu agente está ativado"}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    O atendimento depende das regras e dos canais conectados. Revise em Agentes de IA.
                  </p>
                  <Link href="/inbox" className={cn(buttonVariants({ size: "sm" }), "mt-3")}>
                    Abrir caixa de entrada <ArrowRight className="h-4 w-4" />
                  </Link>
                </>
              ) : guide.complete && guide.brainConnected ? (
                <>
                  <h2 className="font-semibold">Tudo pronto! Ativar {agente}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    As respostas dependem das regras e dos canais conectados. Revise em Agentes de IA.
                  </p>
                  <Button className="mt-3 h-auto max-w-full whitespace-normal" disabled={busy} onClick={() => void encender()}>
                    <Power className="h-4 w-4" />
                    {busy ? "Ativando…" : `Ativar ${agente}`}
                  </Button>
                  {error && (
                    <p role="alert" className="mt-2 text-sm text-destructive">
                      {error}
                    </p>
                  )}
                </>
              ) : guide.complete ? (
                <>
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Inbox className="h-4 w-4 text-muted-foreground" />
                    O CRM está pronto para atendimento manual
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Você pode responder pela caixa de entrada. Para ativar as respostas automáticas, conecte um agente e volte aqui para ativá-lo.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Link href="/inbox" className={buttonVariants({ size: "sm" })}>
                      Abrir caixa de entrada <ArrowRight className="h-4 w-4" />
                    </Link>
                    {guiaDelPar && (
                      <a
                        href={guiaDelPar}
                        target="_blank"
                        rel="noreferrer"
                        className={buttonVariants({ size: "sm", variant: "outline" })}
                      >
                        Como conectar seu agente <ArrowUpRight className="h-4 w-4" />
                      </a>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <h2 className="flex items-center gap-2 font-semibold">
                    <Power className="h-4 w-4 text-muted-foreground" />
                    Última etapa: ativar {agente}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    O agente começa desativado. Enquanto isso, você atende pela caixa de entrada. Depois de configurar e conectar o agente, o botão de ativação aparecerá aqui.
                  </p>
                </>
              )}
            </section>
            <section className="crm-card order-4 grid gap-3 rounded-2xl border bg-card p-4 text-sm sm:p-5">
              <h2 className="font-semibold">Explore o CRM</h2>
              <Link className="flex items-center gap-2 text-brand-text" href="/settings"><Settings2 size={16}/>Empresa e equipe<ArrowRight className="ml-auto" size={15}/></Link>
              <Link className="flex items-center gap-2 text-brand-text" href="/settings/modules"><Layers size={16}/>Módulos disponíveis<ArrowRight className="ml-auto" size={15}/></Link>
              {studio && <Link className="flex items-center gap-2 text-brand-text" href="/redes-sociais"><Share2 size={16}/>Redes sociais<ArrowRight className="ml-auto" size={15}/></Link>}
            </section>
          </div>

          <section className="order-2 min-w-0 flex-1 rounded-2xl border bg-card" aria-labelledby="guide-steps">
            <h2 id="guide-steps" className="border-b px-4 py-3 text-base font-semibold tracking-tight sm:px-5">
              Primeiros passos
            </h2>
            <ol className="divide-y">
              {guide.steps.map((step, index) => {
                const isCurrent = step.key === current;
                const Icon = stepIcons[step.key];
                return (
                  <li
                    key={step.key}
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "flex gap-2 p-3 last:rounded-b-2xl sm:gap-3 sm:px-5 sm:py-4",
                      isCurrent && "bg-brand-tint shadow-[inset_3px_0_var(--accent-text)]"
                    )}
                  >
                    <span aria-hidden className={cn(
                      "grid size-9 shrink-0 place-items-center rounded-lg",
                      step.done ? "bg-brand-tint text-brand-text" : isCurrent ? "border border-brand-soft bg-background text-brand-text" : "bg-subtle text-text-2"
                    )}>
                      <Icon className="h-5 w-5" strokeWidth={1.7} />
                    </span>
                    <div className="min-w-0 flex-1 xl:grid xl:grid-cols-[minmax(0,1fr)_auto] xl:gap-x-5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        <span>Etapa {index + 1}</span>
                        {step.optional && <Badge variant="secondary">Opcional</Badge>}
                        {step.done ? (
                          <span className="inline-flex items-center gap-1 font-medium text-success-text">
                            <Check aria-hidden className="h-3.5 w-3.5" /> Concluída
                          </span>
                        ) : isCurrent ? <span className="font-semibold text-brand-ink">Próxima etapa</span> : null}
                      </div>
                      <h3 className="mt-1 font-semibold tracking-tight xl:col-start-1">{step.title}</h3>
                      <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground xl:col-start-1">{step.description}</p>
                      {!step.done && step.hint && (
                        <p className={cn("mt-2 text-sm xl:col-start-1", step.optional ? "text-text-2" : "text-warning-text")}>
                          {step.hint}
                        </p>
                      )}
                      <div className="mt-3 xl:col-start-2 xl:row-start-1 xl:row-span-4 xl:my-auto">
                        <StepLink step={step} isCurrent={isCurrent} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      </div>
    </div>
  );
}

/** El botón de cada paso. «Conecta tu agente» lleva a una guía externa: se
 *  abre en otra pestaña para no sacar a nadie de su CRM. */
function StepLink({ step, isCurrent }: { step: GuideStep; isCurrent: boolean }) {
  const external = /^https?:\/\//.test(step.href);
  const className = buttonVariants({ size: "sm", variant: isCurrent ? "default" : "outline" });
  const children = step.done ? (
    <>Revisar <span className="sr-only">{step.title}</span>{external ? <ArrowUpRight aria-hidden className="h-4 w-4" /> : <ArrowRight aria-hidden className="h-4 w-4" />}</>
  ) : (
    <>
      {step.cta}
      {external ? <ArrowUpRight className="h-4 w-4" /> : <ArrowRight className="h-4 w-4" />}
    </>
  );
  return external ? (
    <a href={step.href} target="_blank" rel="noreferrer" className={className}>
      {children}
    </a>
  ) : (
    <Link href={step.href} className={className}>
      {children}
    </Link>
  );
}
