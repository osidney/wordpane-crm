"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState, useEffect } from "react";
import { PhoneCall, Headphones } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { PilotPanel, type Pilot } from "@/components/settings/voice-pilot";
import type { AgentCall, Connector } from "@/lib/agent-calls";
import { voiceCenterAction } from "@/server/ai/voice-center";
type Result = Awaited<ReturnType<typeof voiceCenterAction>>;
type Lane = NonNullable<Result["lines"]>[number];
function demoCall(): AgentCall {
  return {
    name: "Lia · Demonstração",
    started: Math.floor(Date.now() / 1000),
    direction: "Recebida",
    number: null,
    duration: 26,
    callback: "Conferir se a equipe recebeu a ligação",
    remoteId: "demo",
    summary: "Cliente solicitou uma proposta e pediu atendimento humano.",
    interest: "Plano comercial",
    attention: "Transferência solicitada, sem confirmação de atendimento.",
    objections: "Prazo de implantação",
    next: "Verificar o retorno da equipe.",
    lines: [
      {
        time: 0,
        speaker: "Agente",
        text: "Olá, sou a Lia, assistente virtual. Como posso ajudar?",
      },
      {
        time: 6,
        speaker: "Cliente",
        text: "Quero uma proposta. Preciso saber o prazo de implantação. Posso falar com uma pessoa?",
      },
      {
        time: 19,
        speaker: "Agente",
        text: "Vou tentar transferir a ligação para a equipe comercial.",
      },
    ],
  };
}
function History({ c }: { c: AgentCall }) {
  return (
    <details className="rounded-xl border bg-subtle p-3">
      <summary className="cursor-pointer font-semibold">
        {c.name} · {c.direction}
        <span className="mt-1 block text-xs font-normal text-muted-foreground">
          {new Date(c.started * 1000).toLocaleString("pt-BR")}{" "}
          {c.duration != null
            ? "· " +
              Math.floor(c.duration / 60) +
              "min " +
              (c.duration % 60) +
              "s"
            : ""}
          {c.number ? " · +" + c.number : ""}
        </span>
      </summary>
      <div className="mt-3 grid gap-2">
        {Object.entries({
          Resumo: c.summary,
          Interesse: c.interest,
          Objeções: c.objections,
          Atenção: c.attention,
          "Próxima ação": c.next,
          Retorno: c.callback,
        }).map(([label, value]) =>
          value ? (
            <div key={label}>
              <b>{label}</b>
              <p>{value}</p>
            </div>
          ) : null,
        )}
        {c.taskCreated && <small>Tarefa de acompanhamento criada</small>}
        <b>Transcrição</b>
        {!c.lines.length && <p>Sem transcrição disponível.</p>}
        {c.lines.map((l, i) => (
          <div key={i} className="rounded-lg bg-background p-2">
            <small className="font-semibold text-brand-text">
              {l.speaker} {l.time != null ? "· " + l.time + "s" : ""}
            </small>
            <p>{l.text}</p>
          </div>
        ))}
      </div>
    </details>
  );
}
export function VoiceCenter() {
  const [status, set] = useState<Result>(),
    [history, hist] = useState<Result>(),
    [page, go] = useState(0),
    [busy, wait] = useState(false),
    [notice, msg] = useState(""),
    [key, choose] = useState(""),
    [agent, select] = useState(""),
    [lines, list] = useState<Lane[]>(),
    [review, ask] = useState<Lane>(),
    [items, load] = useState<(Connector & { pilot?: Pilot })[]>([]),
    [confirm, check] = useState(false),
    [mock, simulate] = useState<AgentCall>();
  useEffect(() => {
    let active = true;
    Promise.all([
      voiceCenterAction({ op: "start" }),
      fetch("/api/settings/agent-calls", { cache: "no-store" }).then((r) =>
        r.ok ? r.json() : [],
      ),
    ])
      .then(([data, agents]) => {
        if (active) {
          set(data);
          load(agents.filter((a: Connector) => a.enabled && a.configured));
        }
      })
      .catch(() => {
        if (active)
          set({
            error: "Não foi possível abrir a central. Atualize a página.",
          });
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(input: Parameters<typeof voiceCenterAction>[0]) {
    if (busy) return;
    wait(true);
    msg("");
    ask(undefined);
    try {
      const result = await voiceCenterAction(input);
      if (input.op === "history") {
        hist(result);
        go(input.page);
      }
      if (input.op === "lines") list(result.lines);
      if (input.op === "enable") list(undefined);
      msg(result.error || result.message || "");
    } catch {
      msg(
        "Falha na comunicação. Confira a situação da linha antes de repetir.",
      );
    } finally {
      wait(false);
    }
  }
  const enabled = items.find((a) => a.id === agent);
  return (
    <section className="grid min-w-0 grid-cols-1 gap-3 rounded-2xl border bg-background p-4 text-sm [overflow-wrap:anywhere]">
      <h2 className="flex items-center gap-2 font-semibold">
        <PhoneCall size={18} className="shrink-0 text-brand-text" />
        Central de ligações
      </h2>
      {!status ? (
        <p role="status">Consultando conexões…</p>
      ) : status.error ? (
        <p role="alert">{status.error}</p>
      ) : (
        <>
          <p className="text-muted-foreground">
            Zernio e ElevenLabs · Encaminhamento de chamadas e acompanhamento
            pós-ligação.
          </p>
          {status.local ? (
            <div className="grid gap-2 rounded-xl bg-subtle p-3">
              <strong>Simulador local</strong>
              <p>
                Exemplo com dados fictícios. Nenhuma chamada será enviada ou
                salva.
              </p>
              <div className="flex flex-wrap gap-2">
                {confirm ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => check(false)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        simulate(demoCall());
                        check(false);
                      }}
                    >
                      Confirmar simulação
                    </Button>
                  </>
                ) : (
                  <Button size="sm" onClick={() => check(true)}>
                    Simular ligação
                  </Button>
                )}
              </div>
              {mock && <History c={mock} />}
            </div>
          ) : (
            <>
              <div className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border p-3">
                <b>Receber ligações telefônicas</b>
                <p>
                  Importe o número em formato internacional no ElevenLabs e
                  atribua o agente. Apenas linhas ativas da Zernio sem rota
                  existente permitem ativação.
                </p>
                {status.keys?.length ? (
                  <>
                    <label className="grid min-w-0 gap-1">
                      Chave Zernio
                      <select
                        className="min-w-0 rounded-lg border bg-background p-2"
                        disabled={busy}
                        value={key}
                        onChange={(e) => {
                          choose(e.target.value);
                          ask(undefined);
                          list(undefined);
                        }}
                      >
                        <option value="">Selecione a chave</option>
                        {status.keys.map((k) => (
                          <option key={k.id} value={k.id}>
                            {k.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy || !key}
                        onClick={() => run({ op: "lines", key })}
                      >
                        Consultar linhas
                      </Button>
                    </div>
                  </>
                ) : (
                  <p>Conecte uma conta Zernio para consultar as linhas.</p>
                )}
                {!items.length ? (
                  <Link
                    href="/settings/api"
                    className="text-brand-text underline"
                  >
                    Configurar o agente e o webhook no ElevenLabs
                  </Link>
                ) : (
                  <label className="grid min-w-0 gap-1">
                    Agente conectado
                    <select
                      className="min-w-0 rounded-lg border bg-background p-2"
                      value={agent}
                      disabled={busy}
                      onChange={(e) => {
                        select(e.target.value);
                        ask(undefined);
                      }}
                    >
                      <option value="">Selecione o agente</option>
                      {items.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {!status.writable && (
                  <small>
                    Modo de consulta. A ativação exige autorização no servidor.
                  </small>
                )}
                {lines?.length === 0 && <p>Nenhuma linha ativa nesta conta.</p>}
                {lines?.map((l) => (
                  <div
                    key={l.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t pt-2"
                  >
                    <div>
                      <strong>{l.number}</strong>
                      <p>
                        {l.id.startsWith("wa:")
                          ? "WhatsApp Business"
                          : "Telefone"}{" "}
                        · {l.mode}
                      </p>
                    </div>
                    {l.mode === "Disponível" && status.writable && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!enabled || busy}
                        onClick={() => ask(l)}
                      >
                        Revisar ativação
                      </Button>
                    )}
                  </div>
                ))}
                {review && enabled && (
                  <div className="grid gap-2 rounded-lg bg-subtle p-3">
                    <p>
                      Encaminhar as chamadas{" "}
                      {review.id.startsWith("wa:")
                        ? "do WhatsApp Business"
                        : "telefônicas"}{" "}
                      de {review.number} para {enabled.name}? Haverá cobrança
                      por uso. Confira os avisos de atendimento por IA e
                      gravação. Para desativar, use a Zernio.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => ask(undefined)}
                      >
                        Cancelar
                      </Button>
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          run({
                            op: "enable",
                            target: {
                              key,
                              id: review.id,
                              number: review.number,
                              connector: enabled.id,
                              confirmed: true,
                            },
                          })
                        }
                      >
                        Confirmar ativação
                      </Button>
                    </div>
                  </div>
                )}
              </div>
              <p>
                Para discagem de teste com a Zernio, configure um tronco SIP no
                ElevenLabs e autorize o destino no servidor.
              </p>
              {enabled && (
                <PilotPanel
                  key={enabled.id}
                  id={enabled.id}
                  pilot={enabled.pilot}
                />
              )}
            </>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b className="flex items-center gap-2">
              <Headphones size={16} />
              Histórico de ligações
            </b>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => run({ op: "history", page: 0 })}
            >
              {history ? "Atualizar" : "Ver histórico"}
            </Button>
          </div>
          {history?.history?.length === 0 && (
            <p>Nenhuma ligação disponível nesta página.</p>
          )}
          {history?.history?.map((c) => (
            <History key={c.remoteId} c={c} />
          ))}
          {history && (history.more || page > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <PageControls page={page + 1}
                previous={<Button
                size="sm"
                variant="outline"
                disabled={busy || !page}
                onClick={() => run({ op: "history", page: page - 1 })}
              ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button
                size="sm"
                variant="outline"
                disabled={busy || !history.more}
                onClick={() => run({ op: "history", page: page + 1 })}
              ><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>
          )}
          {busy && <p role="status">Aguarde…</p>}
          {notice && <p role="status">{notice}</p>}
        </>
      )}
    </section>
  );
}
