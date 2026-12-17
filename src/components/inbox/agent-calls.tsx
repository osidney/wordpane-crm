"use client";
import Link from "next/link";
import { TasksModuleContext } from "@/components/tasks/module-context";
import { useContext, useEffect, useState } from "react";
import { ListTodo, PhoneCall } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import type { AgentCall } from "@/lib/agent-calls";

function clock(sec: number) {
  return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
}
export function CallHistory({ thread }: { thread?: string }) {
  const tasks = useContext(TasksModuleContext);
  const [calls, setCalls] = useState<AgentCall[]>();
  const [error, setError] = useState(false);
  const [page, go] = useState(0);
  const [more, setMore] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const url = thread
      ? "/api/inbox/agent-calls?thread=" + encodeURIComponent(thread)
      : "/api/settings/agent-calls?unlinked=1";
    fetch(url + "&page=" + page, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (!controller.signal.aborted) {
          setCalls(data.items);
          setMore(data.more);
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [thread, revision, page]);
  if (thread && page === 0 && calls?.length === 0 && !error) return null;
  return (
    <section className="grid min-w-0 gap-2 break-words text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2">
        <PhoneCall size={16} aria-hidden />
        <strong>{thread ? "Ligações com IA" : "Ligações sem vínculo"}</strong>
        <Button
          size="sm"
          variant="outline"
          onClick={() => reload((r) => r + 1)}
        >
          Atualizar
        </Button>
      </div>
      {error ? (
        <p role="alert">Não foi possível consultar as ligações.</p>
      ) : !calls ? (
        <p>Buscando ligações…</p>
      ) : calls.length === 0 ? (
        <p>Nenhuma ligação encontrada.</p>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">Análise do ElevenLabs</p>
          {calls.map((c) => (
            <details key={c.remoteId} className="min-w-0 rounded-xl border p-3">
              <summary className="cursor-pointer font-medium">
                {c.name} ·{" "}
                {new Date(c.started * 1000).toLocaleString("pt-BR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
                <span className="block text-xs">
                  {c.direction}
                  {c.duration != null ? " · " + clock(c.duration) : ""}
                  {c.number ? " · +" + c.number : ""}
                </span>
                {c.callback && (
                  <span className="block text-xs font-semibold">
                    {c.callback} ·{" "}
                    {c.taskCreated
                      ? "Tarefa criada"
                      : "Revisão manual necessária"}
                  </span>
                )}
              </summary>
              <div className="mt-2 grid max-h-96 gap-3 overflow-auto whitespace-pre-wrap">
                {[
                  ["Resumo", c.summary || "Resumo indisponível."],
                  ["Interesse", c.interest],
                  ["Objeções", c.objections],
                  ["Pontos de atenção", c.attention],
                  ["Próxima ação", c.next],
                ].map(([title, value]) =>
                  value ? (
                    <p key={title}>
                      <strong className="block">{title}</strong>
                      {value}
                    </p>
                  ) : null,
                )}
                {tasks && thread && (c.next.trim() || c.summary?.trim()) && (
                  <div className="grid gap-1">
                    <Link
                      prefetch={false}
                      className={buttonVariants({
                        size: "sm",
                        variant: "outline",
                      })}
                      href={
                        "/tarefas?" +
                        new URLSearchParams({
                          nova: "1",
                          tipo: "conversation",
                          origem: thread,
                          ligacao: c.remoteId,
                        })
                      }
                    >
                      <ListTodo size={15} aria-hidden />{" "}
                      {c.taskCreated
                        ? "Preparar outra tarefa"
                        : "Preparar tarefa"}
                    </Link>
                    <span className="text-xs text-muted-foreground">
                      Revise o texto da IA, o responsável e o prazo antes de
                      salvar.
                    </span>
                  </div>
                )}
                <details>
                  <summary className="cursor-pointer font-semibold">
                    Transcrição ({c.lines.length})
                    {c.callback && (
                      <span className="block text-xs font-semibold">
                        {c.callback} ·{" "}
                        {c.taskCreated
                          ? "Tarefa criada"
                          : "Revisão manual necessária"}
                      </span>
                    )}
                  </summary>
                  {c.lines.length === 0 && <p>Sem falas registradas.</p>}
                  {c.lines.map((line, i) => (
                    <p className="mt-2" key={i}>
                      <strong>
                        {line.speaker}{" "}
                        {line.time != null ? clock(line.time) : ""}
                      </strong>
                      <br />
                      {line.text}
                    </p>
                  ))}
                </details>
              </div>
            </details>
          ))}
        </>
      )}
      {(more || page > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => {
              setCalls(undefined);
              go((p) => p - 1);
            }}
          >
            Anterior
          </Button>
          <span>{page + 1}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={!more}
            onClick={() => {
              setCalls(undefined);
              go((p) => p + 1);
            }}
          >
            Próxima
          </Button>
        </div>
      )}
    </section>
  );
}
