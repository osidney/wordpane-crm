"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import Link from "next/link";
import { TasksModuleContext } from "@/components/tasks/module-context";
import { useContext, useEffect, useState } from "react";
import { ListTodo, PhoneCall } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
    <section className="grid min-w-0 grid-cols-1 gap-2 text-sm [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="flex min-w-0 items-center gap-2">
          <PhoneCall
            size={16}
            className="shrink-0 text-brand-text"
            aria-hidden
          />
          {thread ? "Ligações com IA" : "Ligações sem vínculo"}
        </strong>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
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
            <details
              key={c.remoteId}
              className="min-w-0 rounded-xl border bg-background p-3"
            >
              <summary className="cursor-pointer font-semibold marker:text-brand-text">
                {c.name}
                <span className="mt-1 block text-xs font-normal tabular-nums text-muted-foreground">
                  {new Date(c.started * 1000).toLocaleString("pt-BR", {
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                  {" · "}
                  {c.direction}
                  {c.duration != null ? " · " + clock(c.duration) : ""}
                  {c.number && (
                    <span className="mt-0.5 block">+{c.number}</span>
                  )}
                </span>
                {c.callback && (
                  <span className="mt-2 block rounded-lg bg-subtle px-2 py-1.5 text-xs font-medium">
                    {c.callback} ·{" "}
                    {c.taskCreated
                      ? "Tarefa criada"
                      : "Revisão manual necessária"}
                  </span>
                )}
              </summary>
              <div className="mt-3 grid max-h-[min(24rem,55dvh)] min-w-0 grid-cols-1 gap-3 overflow-y-auto whitespace-pre-wrap border-t pt-3">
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
                  <div className="grid min-w-0 grid-cols-1 gap-1">
                    <Link
                      prefetch={false}
                      className={cn(
                        buttonVariants({ size: "sm", variant: "outline" }),
                        "h-auto min-h-8 whitespace-normal py-1 text-center",
                      )}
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
                  </summary>
                  {c.lines.length === 0 && <p>Sem falas registradas.</p>}
                  {c.lines.map((line, i) => (
                    <p className="mt-2 rounded-lg bg-subtle p-2" key={i}>
                      <strong className="mb-1 flex flex-wrap items-center justify-between gap-1 text-xs">
                        {line.speaker}
                        {line.time != null && (
                          <span className="font-normal tabular-nums text-muted-foreground">
                            {clock(line.time)}
                          </span>
                        )}
                      </strong>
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
          <PageControls page={page + 1}
            previous={<Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => {
              setCalls(undefined);
              go((p) => p - 1);
            }}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            size="sm"
            variant="outline"
            disabled={!more}
            onClick={() => {
              setCalls(undefined);
              go((p) => p + 1);
            }}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </div>
      )}
    </section>
  );
}
