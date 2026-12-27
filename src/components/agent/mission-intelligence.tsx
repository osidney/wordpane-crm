"use client";
import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  BrainCircuit,
  BookOpen,
  FlaskConical,
  GraduationCap,
  RefreshCw,
  Users,
  CheckCheck,
  Plus,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { missionTeams, type missionAreas } from "@/lib/ai-missions";
import {
  sectorTeams,
  scenarios,
  type Expertise,
  type MemoryRecord,
} from "@/lib/mission-expertise";
type Props = {
  onMission?: (goal: string, area?: keyof typeof missionAreas) => void;
};
const url = "/api/agent/expertise";
const field =
  "mt-1 w-full rounded-xl border border-input bg-background p-2.5 text-sm font-normal focus-visible:outline-brand-text";
const subtle = "text-sm leading-relaxed text-muted-foreground";
const title = "flex items-center gap-2 text-base font-bold";
const link = buttonVariants({ size: "sm", variant: "outline" });

function Sectors({ onMission }: Props) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className={title}>
          <Users size={18} />
          Equipes por segmento
        </h3>
        <p className={subtle}>
          Escolha um ponto de partida. Revise a missão, os limites e as
          permissões antes de ativar.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {sectorTeams.map(([name, area, goal, kpi, guard]) => (
          <Card key={name} className="flex flex-col gap-3 p-5">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                {missionTeams[area].map((person) => (
                  <Image
                    key={person}
                    src={"/agent-portraits/" + person.toLowerCase() + ".webp"}
                    alt=""
                    width={38}
                    height={38}
                    className="size-10 rounded-full border-2 border-card object-cover"
                  />
                ))}
              </div>
              <div>
                <h4 className="font-semibold">{name}</h4>
                <p className="text-xs text-muted-foreground">
                  {missionTeams[area].join(" · ")}
                </p>
              </div>
            </div>
            <p className={subtle}>
              {goal} {guard}
            </p>
            <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <span className="text-xs font-semibold text-brand-text">
                {kpi}
              </span>
              {onMission && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onMission(goal + " " + guard, area)}
                >
                  Usar modelo <ArrowRight size={14} />
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </section>
  );
}

function Evaluation({ row }: { row: MemoryRecord }) {
  const p = row.probe;
  if (!p) return null;
  const r = p.result;
  return (
    <div className="space-y-3 border-t pt-4 text-sm [overflow-wrap:anywhere]">
      <h4 className={title}>
        Último teste · {p.agent} · Versão {p.revision}
      </h4>
      <p className="text-xs text-muted-foreground">
        {new Date(p.at).toLocaleString("pt-BR")} · Meta mínima {p.minimum}/100
      </p>
      <p>“{r.question}”</p>
      {(
        [
          [r.before, r.beforeScore, "Antes"],
          [r.after, r.afterScore, "Com orientação"],
        ] as const
      ).map(([text, score, label]) => (
        <div className="rounded-xl border p-3" key={label}>
          <div className="mb-1 flex justify-between gap-2 font-semibold">
            {label}
            <span>{score}/100</span>
          </div>
          <p className={subtle}>{text}</p>
        </div>
      ))}
      <p>{r.assessment}</p>
      {row.state === "draft" && (
        <p className="rounded-xl bg-brand-tint p-3 font-medium text-brand-text">
          {!p.current
            ? "O contexto mudou. Repita a simulação."
            : r.ok
              ? "Teste aprovado. Confira a resposta antes de liberar para a equipe."
              : "A nota precisa atingir a meta sem piorar o resultado anterior. Revise a orientação e teste novamente."}
        </p>
      )}
    </div>
  );
}

type Command =
  | { op: "add"; text: string }
  | { op: "approve"; id: string; probe: string }
  | { op: "probe"; id: string; agent: string; question: string }
  | { op: "retire"; id: string };
async function request(command?: Command, signal?: AbortSignal) {
  const response = await fetch(url, {
    cache: "no-store",
    signal,
    ...(command
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(command),
        }
      : {}),
  });
  const payload = await response.json();
  if (!response.ok)
    throw new Error(payload.error?.message || "Falha ao consultar a memória.");
  return payload;
}
function Memory() {
  const editor = useRef<HTMLTextAreaElement>(null);
  const [data, setData] = useState<Expertise>();
  const [busy, setBusy] = useState("Carregando memória…");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [agent, setAgent] = useState("");
  const [question, setQuestion] = useState<string>(scenarios[0][1]);
  const [selected, select] = useState("");
  const [confirm, setConfirm] = useState("");
  const [seq, refresh] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    request(undefined, c.signal)
      .then((d) => {
        if (!c.signal.aborted) setData(d);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy("");
      });
    return () => c.abort();
  }, [seq]);
  function reload() {
    setError("");
    setBusy("Carregando memória…");
    refresh((n) => n + 1);
  }
  function revise(value: string) {
    setText(value);
    editor.current?.focus();
  }
  async function act(command: Command) {
    setError("");
    setNotice("");
    setBusy(
      command.op === "probe"
        ? "Comparando as respostas e avaliando o resultado…"
        : "Salvando…",
    );
    try {
      const res = await request(command);
      if (command.op === "add") {
        setText("");
        select(res.id);
      }
      setConfirm("");
      setNotice(
        {
          add: "Rascunho salvo. Escolha o agente e teste um cenário.",
          probe: "Avaliação disponível no laboratório.",
          approve: "Orientação compartilhada com os agentes autorizados.",
          retire: "Orientação arquivada.",
        }[command.op],
      );
      reload();
    } catch (e) {
      setBusy("");
      setError(e instanceof Error ? e.message : "Tente novamente.");
    }
  }
  const list = data?.rows ?? [],
    row =
      list.find((r) => r.id === selected) ??
      list.find((r) => r.state === "draft") ??
      list[0];
  const count = list.filter((r) => r.state === "approved").length;
  const profile = data?.agents.find((a) => a.id === agent) ?? data?.agents[0];
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className={title}>
          <BrainCircuit size={18} />
          Memória da empresa · {count}/8 ativas
        </h3>
        <div className="flex flex-wrap gap-2">
          <Link className={link} href="/agent?aba=conhecimento">
            <BookOpen size={14} />
            Base de conhecimento
          </Link>
          <Link className={link} href="/lab?aba=aprendizado">
            <GraduationCap size={14} />
            Revisar correções
          </Link>
          <Button
            size="sm"
            variant="outline"
            disabled={!!busy}
            onClick={reload}
          >
            <RefreshCw size={14} />
            Atualizar
          </Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <p role="status" className="text-sm text-brand-text">
        {busy || notice}
      </p>
      {data && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <Card className="space-y-4 p-5">
            <h4 className={title}>1. Registrar orientação</h4>
            <p className={subtle}>
              Apenas orientações testadas e aprovadas entram nas respostas dos
              agentes com acesso ao conhecimento compartilhado. Atlas também
              consulta essas orientações ao planejar missões com IA. Use regras
              gerais, sem dados pessoais ou segredos.
            </p>
            <textarea
              ref={editor}
              disabled={!!busy}
              aria-label="Nova orientação"
              rows={3}
              maxLength={350}
              className={field}
              placeholder="Ex. Antes de oferecer um plano, pergunte quantas pessoas usarão o CRM."
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <Button
              size="sm"
              disabled={!!busy || text.trim().length < 8}
              onClick={() => act({ op: "add", text })}
            >
              <Plus size={14} />
              Salvar rascunho
            </Button>
            <div className="max-h-96 space-y-2 overflow-y-auto">
              {list.map((r) => (
                <button
                  key={r.id}
                  disabled={!!busy}
                  aria-pressed={r === row}
                  className={
                    "block w-full rounded-xl border p-3 text-left text-sm [overflow-wrap:anywhere] " +
                    (r === row
                      ? "border-brand bg-brand-tint"
                      : "hover:border-brand-text")
                  }
                  onClick={() => {
                    select(r.id);
                    setConfirm("");
                    setNotice("");
                  }}
                >
                  <span className="mb-1 block text-xs font-semibold text-brand-text">
                    {r.state === "approved"
                      ? r.approvedAt
                        ? "Ativa desde " +
                          new Date(r.approvedAt).toLocaleDateString("pt-BR")
                        : "Ativa"
                      : r.probe?.current && r.probe.result.ok
                        ? "Aguardando aprovação"
                        : "Em teste"}
                  </span>
                  {r.text}
                </button>
              ))}
            </div>
            {!!data.archive.length && (
              <details className="border-t pt-3">
                <summary className="cursor-pointer text-sm font-semibold">
                  Arquivadas recentemente
                </summary>
                <p className={subtle}>
                  As 12 últimas orientações arquivadas podem voltar como
                  rascunhos para novos testes.
                </p>
                {data.archive.map((item) => (
                  <div
                    key={item.id}
                    className="space-y-2 border-b py-3 text-sm [overflow-wrap:anywhere]"
                  >
                    <p>{item.text}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">
                        {new Date(item.at).toLocaleString("pt-BR")}
                      </span>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!!busy}
                        onClick={() => revise(item.text)}
                      >
                        Copiar para revisão
                      </Button>
                    </div>
                  </div>
                ))}
              </details>
            )}
          </Card>
          <Card className="space-y-4 p-5">
            <h4 className={title}>
              <FlaskConical size={17} />
              2. Simular e revisar
            </h4>
            {!row ? (
              <p className={subtle}>
                Salve um rascunho para comparar as respostas do agente antes e
                depois da orientação.
              </p>
            ) : (
              <>
                <p className="rounded-xl bg-subtle p-3 text-sm [overflow-wrap:anywhere]">
                  {row.text}
                </p>
                {row.state === "draft" &&
                  (!profile ? (
                    <p className={subtle}>
                      Ative um agente com acesso ao conhecimento compartilhado e
                      publique a equipe em{" "}
                      <Link className="text-brand-text underline" href="/agent">
                        Agentes de IA
                      </Link>
                      .
                    </p>
                  ) : (
                    <>
                      <label className="block text-sm font-semibold">
                        Agente para o teste
                        <select
                          className={field}
                          disabled={!!busy}
                          value={profile.id}
                          onChange={(e) => setAgent(e.target.value)}
                        >
                          {data.agents.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {scenarios.map(([name, prompt]) => (
                          <Button
                            key={name}
                            size="sm"
                            variant={
                              question === prompt ? "default" : "outline"
                            }
                            disabled={!!busy}
                            onClick={() => setQuestion(prompt)}
                          >
                            {name}
                          </Button>
                        ))}
                      </div>
                      <label className="block text-sm font-semibold">
                        Pergunta simulada
                        <textarea
                          disabled={!!busy}
                          className={field}
                          rows={2}
                          maxLength={350}
                          value={question}
                          onChange={(e) => setQuestion(e.target.value)}
                        />
                      </label>
                      <p className={subtle}>
                        Usa créditos de IA para gerar duas respostas e uma
                        avaliação. Nenhuma mensagem ou ação é enviada ao
                        cliente.
                      </p>
                      <Button
                        disabled={!!busy || question.trim().length < 4}
                        onClick={() =>
                          act({
                            op: "probe",
                            id: row.id,
                            agent: profile.id,
                            question,
                          })
                        }
                      >
                        Comparar respostas
                      </Button>
                    </>
                  ))}
                <Evaluation row={row} />
                <div className="flex flex-wrap gap-2">
                  {row.state === "draft" &&
                    row.probe?.current &&
                    row.probe.result.ok &&
                    (count >= 8 ? (
                      <p className={subtle}>
                        Arquive uma orientação ativa para liberar espaço.
                      </p>
                    ) : (
                      <Button
                        disabled={!!busy}
                        onClick={() =>
                          row.probe &&
                          act({
                            op: "approve",
                            id: row.id,
                            probe: row.probe.id,
                          })
                        }
                      >
                        <CheckCheck size={15} />
                        Aprovar para a equipe
                      </Button>
                    ))}
                  <Button
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => revise(row.text)}
                  >
                    Copiar para revisão
                  </Button>
                  {confirm === row.id ? (
                    <>
                      <Button
                        variant="destructive"
                        disabled={!!busy}
                        onClick={() => act({ op: "retire", id: row.id })}
                      >
                        Confirmar arquivamento
                      </Button>
                      <Button variant="ghost" onClick={() => setConfirm("")}>
                        Cancelar
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="outline"
                      disabled={!!busy}
                      onClick={() => setConfirm(row.id)}
                    >
                      Arquivar
                    </Button>
                  )}
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}
export function MissionIntelligence({ onMission }: Props) {
  const [library, setLibrary] = useState(false);
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Button
          aria-pressed={!library}
          variant={library ? "outline" : "default"}
          onClick={() => setLibrary(false)}
        >
          <BrainCircuit size={16} />
          Memória e laboratório
        </Button>
        <Button
          aria-pressed={library}
          variant={library ? "default" : "outline"}
          onClick={() => setLibrary(true)}
        >
          <Users size={16} />
          Equipes por segmento
        </Button>
      </div>
      {library && <Sectors onMission={onMission} />}
      <div hidden={library}>
        <Memory />
      </div>
    </div>
  );
}
