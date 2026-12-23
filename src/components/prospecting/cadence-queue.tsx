"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  Check,
  Clock3,
  Mail,
  MessageCircle,
  Phone,
  RefreshCw,
  SkipForward,
  UserRound,
} from "lucide-react";
import type { TeamDirectory } from "@/lib/work-queue";
import { channels } from "@/lib/prospect-cadence";
import type { QueuePage, QueueItem } from "@/server/prospecting/cadence-queue";
import { Button } from "@/components/ui/button";
import { api, useData, Field, Notice } from "./common";
import s from "./prospecting.module.css";
import c from "./cadence.module.css";
const path = "/api/prospecting/cadence-queue";
const icons = { call: Phone, email: Mail, whatsapp: MessageCircle };
export function DailyQueue({
  team,
  manage,
  open,
  active,
}: {
  team: TeamDirectory;
  manage: boolean;
  open: (id: string) => void;
  active: boolean;
}) {
  const [owner, setOwner] = useState(manage ? "" : team.current);
  const [period, setPeriod] = useState("today");
  const [page, setPage] = useState(1);
  const [version, refresh] = useState(0);
  const [poll, revalidate] = useState(0);
  const [busy, wait] = useState(false);
  const [notice, report] = useState<{ text: string; error: boolean }>();
  const query = new URLSearchParams({
    owner,
    period,
    page: String(page),
    v: String(version),
  });
  const { data, error } = useData<QueuePage>(
    active ? path + "?" + query : null,
    poll,
  );
  const last = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : null;
  useEffect(() => {
    if (last && page > last) setPage(last);
  }, [last, page]);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (!document.hidden) revalidate((v) => v + 1);
    }, 60000);
    return () => clearInterval(timer);
  }, [active]);
  async function progress(item: QueueItem, status: "done" | "skipped") {
    if (
      busy ||
      !(await askCrm({title:"Atualizar etapa?", message:(status === "done" ? "Concluir" : "Pular") +
          " a etapa " +
          item.position +
          " de " +
          item.name +
          "? Nenhum contato será feito.", confirmLabel:status==="done"?"Concluir etapa":"Pular etapa", tone:"success"}))
    )
      return;
    wait(true);
    try {
      await api(
        path,
        { id: item.id, revision: item.revision, status },
        "PATCH",
      );
      report({
        error: false,
        text:
          item.name +
          (status === "done" ? " · Etapa concluída." : " · Etapa pulada."),
      });
    } catch (e) {
      report({ error: true, text: (e as Error).message });
    } finally {
      refresh((v) => v + 1);
      wait(false);
    }
  }
  if (!active) return null;
  return (
    <section
      className={`${s.panel} ${c.queue}`}
      aria-label="Fila diária de cadências"
    >
      <div className={c.queueHead}>
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <span className={c.icon}>
              <CalendarClock aria-hidden size={18} />
            </span>
            Fila diária de cadências{" "}
            {data && (
              <span className="rounded-lg bg-subtle px-2 text-sm">
                {data.total}
              </span>
            )}
          </h2>
          <p className={s.meta}>
            Próxima etapa de cada empresa. Concluir ou pular não envia mensagens
            nem inicia ligações.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={busy}
          onClick={() => refresh((v) => v + 1)}
        >
          <RefreshCw size={14} />
          Atualizar
        </Button>
      </div>
      <div className={s.grid}>
        <Field label="Vendedor">
          <select
            value={owner}
            disabled={busy}
            onChange={(e) => {
              setOwner(e.target.value);
              setPage(1);
              report(undefined);
            }}
          >
            <option value="">Toda a equipe</option>
            {team.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Prazo e situação">
          <select
            value={period}
            disabled={busy}
            onChange={(e) => {
              setPeriod(e.target.value);
              setPage(1);
              report(undefined);
            }}
          >
            <option value="today">Hoje e atrasadas</option>
            <option value="late">Atrasadas</option>
            <option value="future">A partir de amanhã</option>
            <option value="all">Todas as pendentes</option>
            <option value="stopped">Interrompidas</option>
          </select>
        </Field>
      </div>
      <Notice message={notice?.text} error={notice?.error} />
      <Notice message={error} error />
      {!error && !data && <p role="status">Carregando cadências…</p>}
      {data && !data.total && (
        <p role="status" className={c.empty}>
          Nenhuma etapa para os filtros selecionados.
        </p>
      )}
      {data?.items.map((item) => {
        const Icon = icons[item.step.channel];
        return (
          <article key={item.id} className={`${s.record} ${c.item}`}>
            <div className={c.summary}>
              <h3 className="min-w-0 font-semibold">{item.name}</h3>
              <p className="text-sm">{item.step.action}</p>
              <div className={c.metadata}>
                <span className="inline-flex items-center gap-1">
                  <Icon size={14} />
                  {channels[item.step.channel]} · Etapa {item.position} de{" "}
                  {item.total}
                </span>
                <time
                  dateTime={item.step.due}
                  className={
                    "inline-flex items-center gap-1 " +
                    (item.late && !item.reason
                      ? "font-semibold text-danger"
                      : "")
                  }
                >
                  <Clock3 size={14} />
                  {item.late && !item.reason ? "Atrasada · " : ""}
                  {new Date(item.step.due).toLocaleString("pt-BR", {
                    timeZone: data.timezone,
                    dateStyle: "short",
                    timeStyle: "short",
                  })}
                </time>
                <span className="inline-flex items-center gap-1">
                  <UserRound size={14} />
                  {team.members.find((m) => m.id === item.owner)?.name ||
                    "Sem responsável"}
                </span>
              </div>
              {item.reason && (
                <p className={c.stopped}>Interrompida · {item.reason}</p>
              )}
            </div>
            <div className={c.controls}>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => open(item.id)}
              >
                Abrir ficha <ArrowUpRight size={14} />
              </Button>
              {!item.reason && (manage || item.owner === team.current) && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => progress(item, "skipped")}
                  >
                    <SkipForward size={14} />
                    Pular
                  </Button>
                  <Button
                    size="sm"
                    disabled={busy}
                    onClick={() => progress(item, "done")}
                  >
                    <Check size={14} />
                    Concluir
                  </Button>
                </>
              )}
            </div>
          </article>
        );
      })}
      {data && (
        <p className={s.meta}>Fuso horário da agenda · {data.timezone}</p>
      )}
      {last !== null && last > 1 && (
        <nav
          className="flex flex-wrap items-center justify-end gap-3 text-sm"
          aria-label="Paginação das cadências"
        >
          <PageControls page={page} pages={last}
            previous={<Button
            size="sm"
            variant="outline"
            disabled={busy || page <= 1}
            onClick={() => setPage(page - 1)}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            size="sm"
            variant="outline"
            disabled={busy || page >= last}
            onClick={() => setPage(page + 1)}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </nav>
      )}
    </section>
  );
}
