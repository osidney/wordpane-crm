"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Network,
  ArrowUpRight,
  ShieldCheck,
  Play,
  Pause,
  History,
  CheckCircle2,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  areas,
  modes,
  descriptions,
  denial,
  update,
  type Area,
  type Policy,
} from "@/lib/autonomy";
import { saveControl } from "./actions";
import s from "./panel.module.css";
type MapLabels = Record<string, string>;
const statuses: MapLabels = {
  reserved: "Em verificação",
  done: "Concluída",
  review: "Conferir resultado",
  failed: "Falhou",
  changed: "Configuração",
  blocked: "Bloqueada",
  pending: "Revisão humana",
  suggested: "Sugestão",
  observed: "Observada",
};
type Data = {
  area: Area;
  revision: number;
  rules: Policy;
  paused: boolean;
  agents: MapLabels;
  channels: MapLabels;
  zone: string;
  page: number;
  more: boolean;
  team: number;
  ready: number;
  linked: number;
  enabled: boolean;
  budget: boolean;
  metrics: number[];
  history: {
    conversation: string;
    id: string;
    time: string;
    status: string;
    reason: string;
    action: string;
    agent: string;
    channel: string;
    revision: number;
  }[];
};
export function Panel({ data: d }: { data: Data }) {
  const router = useRouter();
  const { area, revision, paused } = d,
    info = areas[area],
    actions: MapLabels = info.actions;
  const [p, set] = useState(d.rules),
    [message, say] = useState(""),
    [tested, test] = useState(false),
    [busy, run] = useTransition();
  const patch = (v: Partial<Policy>) => {
    set({ ...p, ...v });
    test(false);
    say("");
  };
  const save = (pause?: boolean) =>
    run(async () => {
      try {
        const error = await saveControl(
          pause === undefined
            ? { area, revision, value: p }
            : { revision, paused: pause },
        );
        say(error || "Regras atualizadas.");
        if (!error) router.refresh();
      } catch {
        say(
          "Falha ao atualizar. Confira o histórico antes de tentar novamente.",
        );
      }
    });
  const active = ["auto", "manager"].includes(p.mode);
  const valid = update.safeParse({ area, revision, value: p }).success;
  const checks = (
    key: "agents" | "actions" | "channels",
    labels: MapLabels,
    title: string,
  ) => (
    <fieldset>
      <legend>{title}</legend>
      <div className={s.flex}>
        {Array.from(new Set([...Object.keys(labels), ...p[key]])).map((k) => (
          <label className={s.check} key={k}>
            <input
              type="checkbox"
              checked={p[key].includes(k)}
              onChange={(e) =>
                patch({
                  [key]: e.target.checked
                    ? [...p[key], k]
                    : p[key].filter((i) => i !== k),
                })
              }
            />
            {labels[k] || "Indisponível"}
          </label>
        ))}
      </div>
    </fieldset>
  );
  const next = d.rules.mode!=="inherit" && JSON.stringify(d.rules)===JSON.stringify(p)
    ? "Confira a operação no módulo de origem"
    : !p.goal.trim()
    ? "Defina o resultado esperado"
    : p.mode === "inherit"
      ? "Escolha como a IA pode atuar"
      : active && !p.actions.length
        ? "Selecione as ações permitidas"
        : !valid
          ? "Revise o horário e o limite diário"
          : !tested
            ? "Simule as regras antes de salvar"
            : JSON.stringify(d.rules) !== JSON.stringify(p)
              ? "Salve as regras desta área"
              : "Confira a operação no módulo de origem";
  const url = (n: number) =>
    "/agent/autonomia?area=" + area + "&page=" + n + "#historico";
  return (
    <main className={s.page}>
      <div className={s.content}>
        <PageHeader
          icon={Network}
          title="Central de autonomia"
          description="Escolha o que delegar e acompanhe as decisões dos agentes."
          actions={
            <div className={s.flex}>
              <Link href="/agent" data-back className={buttonVariants({variant:"outline"})}><ArrowLeft size={16} aria-hidden/> Voltar aos agentes</Link>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => save(!paused)}
              >
                {paused ? <Play size={15} /> : <Pause size={15} />}
                {paused ? "Retomar áreas" : "Pausar áreas"}
              </Button>
            </div>
          }
        />
        <nav className={s.nav}>
          {Object.entries(areas).map(([key, item]) => (
            <Link
              key={key}
              href={"/agent/autonomia?area=" + key}
              aria-current={key === area ? "page" : undefined}
            >
              {item.name}
            </Link>
          ))}
        </nav>
        <div className={s.banner}>
          <div>
            <small>{paused ? "OPERAÇÃO PAUSADA" : "PRÓXIMA ETAPA"}</small>
            <h2>{paused ? "Novas ações automáticas bloqueadas" : next}</h2>
            <p>
              Modo salvo · {modes[d.rules.mode]} · A pausa protege as cinco
              áreas. Ações já iniciadas ou agendadas fora do CRM podem
              continuar.
            </p>
          </div>
          <Link href={info.url}>
            Abrir módulo <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className={s.cols}>
          <section className={s.card}>
            <h2>
              <ShieldCheck size={19} />
              Regras de {info.name}
            </h2>
            <label>
              Objetivo da área
              <input
                value={p.goal}
                maxLength={300}
                placeholder="Ex. Qualificar empresas antes do primeiro contato"
                onChange={(e) => patch({ goal: e.target.value })}
              />
            </label>
            <p>
              Referência para a equipe. Defina as instruções do agente e a
              missão no módulo de origem.
            </p>
            <label>
              Nível de autonomia
              <select
                value={p.mode}
                onChange={(e) =>
                  patch({ mode: e.target.value as Policy["mode"] })
                }
              >
                {Object.entries(modes)
                  .filter(([k]) => k !== "manager" || area === "management")
                  .map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
              </select>
            </label>
            <p>
              {descriptions[p.mode]} As permissões do módulo continuam valendo.
              Esta central não ativa canais.
            </p>
            {active && (
              <>
                {checks("actions", actions, "Ações permitidas")}
              {area==="service"&&<p>Todo atendimento automático precisa de Responder. Para agendar e responder, autorize as duas ações e reserve ao menos duas operações.</p>}
              {area==="marketing"&&<p>A fila precisa gerar o rascunho antes de publicar. Para revisão humana, permita apenas a geração.</p>}
              {area==="prospecting"&&<p>Autorize a pesquisa e o envio separadamente. A abordagem automática exige autorização de WhatsApp no cadastro.</p>}
                <div className={s.fields}>
                  {(["limit", "from", "until"] as const).map((k, i) => (
                    <label key={k}>
                      {["Ações por dia", "Início (h)", "Fim (h)"][i]}
                      <input
                        type="number"
                        min={k === "from" ? 0 : 1}
                        max={[10000, 23, 24][i]}
                        value={p[k]}
                        onChange={(e) => patch({ [k]: Number(e.target.value) })}
                      />
                    </label>
                  ))}
                </div>
                <p>
                  {d.zone} · O horário final é exclusivo. Tentativas reservadas
                  contam para o limite.
                </p>
                {area !== "marketing" &&
                  checks("agents", d.agents, "Especialistas")}
                {checks(
                  "channels",
                  d.channels,
                  area === "management" ? "Setores" : "Canais",
                )}
                <p>
                  Sem seleção de especialista ou canal, valem todos os
                  autorizados pelo módulo.
                </p>
              </>
            )}
            {tested && (
              <div className={s.preview} role="status">
                <strong>Simulação local · sem envio</strong>
                <p>
                  Primeira tentativa às {p.from}h, sem consumo anterior, com o
                  primeiro especialista e canal selecionados.
                </p>
                {Object.entries(actions).map(([action, label]) => (
                  <div key={action}>
                    <b>{label}</b> ·{" "}
                    {denial(
                      paused,
                      p,
                      {
                        agent: p.agents[0] || "",
                        channel: p.channels[0] || "",
                        action,
                      },
                      p.from,
                      0,
                    ) || "Passa pela central"}
                  </div>
                ))}
                <p>
                  Esta simulação verifica só as regras acima. Teste o
                  comportamento da IA no Laboratório.
                </p>
              </div>
            )}
            <div className={s.flex}>
              <Button
                variant="outline"
                disabled={!valid || busy}
                onClick={() => test(true)}
              >
                Simular regras
              </Button>
              <Button
                disabled={busy || !valid || (active && !tested)}
                onClick={() => save()}
              >
                Salvar regras
              </Button>
            </div>
            {message && <p role="alert">{message}</p>}
          </section>
          <aside className={s.stack}>
            <section className={s.card}>
              <h2>Preparação da equipe</h2>
              <p>
                Equipe publicada · {d.team ? "versão " + d.team : "sem versão"}{" "}
                · {d.enabled ? "central ligada" : "central desligada"}
              </p>
              {[
                [
                  "Especialistas e conhecimento",
                  d.ready + " com base própria e instruções",
                  "/agent?aba=conhecimento",
                ],
                [
                  "Conexões e atendimento",
                  d.linked + " canais em automático",
                  "/agent#canais",
                ],
                [
                  "Permissões e transferências",
                  "Conferir diagnóstico",
                  "/agent#diagnostico",
                ],
                [
                  "Orçamento de IA",
                  d.budget
                    ? "Limite mensal configurado"
                    : "Revisar limite mensal",
                  "/agent#custos",
                ],
                [
                  "Laboratório",
                  "Validar cenários e respostas",
                  "/agent#laboratorio",
                ],
                [
                  "Gestão e aprovações",
                  "Revisar ações internas",
                  "/agent/gestao",
                ],
              ].map(([title, desc, href], i) => (
                <Link className={s.row} href={href!} key={title}>
                  <span>{i + 1}</span>
                  <div>
                    {title}
                    <p>{desc}</p>
                  </div>
                  <ArrowUpRight size={16} />
                </Link>
              ))}
            </section>
            <section className={s.card}>
              <h2>
                <CheckCircle2 size={18} />
                Últimas 24 horas
              </h2>
              <div className={s.fields}>
                {d.metrics.map((n, i) => (
                  <div key={i}>
                    <strong className={s.num}>{n}</strong>
                    <p>{["Concluídas", "Retidas", "A conferir"][i]}</p>
                  </div>
                ))}
              </div>
              <a href="#historico">Ver histórico ↓</a>
            </section>
          </aside>
        </div>
        <section className={s.card} id="historico">
          <h2>
            <History size={18} />
            Histórico · {info.name}
          </h2>
          <p>
            Decisões da central e mudanças de configuração. No modo Seguir o
            módulo, consulte as execuções no próprio módulo.
          </p>
          {!d.history.length && <p>Nenhuma decisão registrada nesta página.</p>}
          {d.history.map((h) => (
            <div key={h.id} className={s.event}>
              <div>
                <b>{actions[h.action] || "Política"}</b> ·{" "}
                {statuses[h.status] || h.status}
                <p>
                  {[h.time, h.agent, h.channel, "Revisão " + h.revision]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <p>{h.reason}</p>
              <Link href={h.conversation || info.url}>
                {h.conversation ? "Abrir conversa" : "Abrir módulo"} ↗
              </Link>
            </div>
          ))}
          <div className={s.flex}>
            {d.page > 1 && <Link href={url(d.page - 1)}>Anterior</Link>}Página{" "}
            {d.page}
            {d.more && <Link href={url(d.page + 1)}>Próxima</Link>}
          </div>
        </section>
      </div>
    </main>
  );
}
