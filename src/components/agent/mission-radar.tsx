"use client";
import Link from "next/link";
import { useState, useEffect } from "react";
import {
  CalendarDays,
  MessagesSquare,
  BriefcaseBusiness,
  ListChecks,
  Target,
  Radar,
  RefreshCw,
  ArrowUpRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";

import {
  missionAreas,
  missionTeams,
  type MissionPlan,
} from "@/lib/ai-missions";
import type { RadarItem } from "@/lib/mission-planning";
import s from "./mission-center.module.css";
export function MissionRadar({
  onMission,
}: {
  onMission?: (goal: string, area?: MissionPlan["area"]) => void;
}) {
  const [rows, setRows] = useState<RadarItem[]>(),
    [failed, setFailed] = useState(false),
    [run, setRun] = useState(0),
    [all, setAll] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/agent/missions/radar", {
      cache: "no-store",
      signal: ctrl.signal,
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const items = await r.json();
        if (!ctrl.signal.aborted) setRows(items);
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setFailed(true);
      });
    return () => ctrl.abort();
  }, [run]);
  return (
    <section className={s.radar}>
      <div className={s.head}>
        <h2>
          <Radar />
          Radar de oportunidades
        </h2>
        <Button
          size="sm"
          type="button"
          variant="outline"
          disabled={!rows && !failed}
          onClick={() => {
            setRows(undefined);
            setFailed(false);
            setRun(run + 1);
          }}
        >
          <RefreshCw size={15} /> Atualizar radar
        </Button>
      </div>
      <p className="mb-4 text-sm text-[var(--text-2)]" role="status">
        {failed
          ? "Não foi possível consultar as áreas do CRM."
          : !rows
            ? "Verificando as áreas do CRM…"
            : rows.length
              ? "Pendência mais urgente de cada área. Confira a origem antes de criar uma missão."
              : "Nenhuma pendência identificada agora."}
      </p>
      <div className={s.opportunities}>
        {rows?.slice(0, all ? rows.length : 4).map((r) => {
          const Icon =
            (
              {
                support: MessagesSquare,
                sales: BriefcaseBusiness,
                productivity: ListChecks,
                agenda: CalendarDays,
              } as Partial<Record<string, typeof Target>>
            )[r.area] ?? Target;
          return (
            <article key={r.area} data-area={r.area}>
              <div className={s.line}>
                <span className={s.symbol}>
                  <Icon size={19} />
                </span>
                <div className={s.grow}>
                  <b>{missionAreas[r.area]}</b>
                  <small>{missionTeams[r.area].join(" e ")}</small>
                </div>
                <span className={s.badge}>
                  {r.count} {r.count === 1 ? "registro" : "registros"}
                </span>
              </div>
              <div>
                <b>{r.title}</b>
                <p>{r.detail}</p>
              </div>
              <div className={s.head}>
                <Link href={r.href} className={s.link}>
                  Ver origem <ArrowUpRight size={14} className="inline" />
                </Link>
                {onMission && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      onMission(
                        (
                          "Revisar pendências de " +
                          missionAreas[r.area] +
                          " · " +
                          r.title
                        ).slice(0, 400),
                        r.area,
                      )
                    }
                  >
                    Planejar missão
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
      {rows && rows.length > 4 && (
        <button className={s.link} onClick={() => setAll(!all)}>
          {all ? "Ver menos" : `Ver todas as áreas (${rows.length})`}
        </button>
      )}
    </section>
  );
}
