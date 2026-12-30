import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { GoogleAgendaResult } from "@/server/agenda/google-calendar";
import { DayList, DayRefresh } from "./plan-body";
import { planningRows, withGoogleAgenda, type PlannedItem } from "./planning";
import styles from "./day.module.css";

type GoogleSchedule = Promise<GoogleAgendaResult>;
type PanelProps = {
  items: PlannedItem[];
  today: string;
  firstDay: string;
  teamView: boolean;
  agenda: boolean;
};

function Panel({ items, today, firstDay, teamView, agenda, status }: PanelProps & {
  status?: GoogleAgendaResult["status"] | "pending";
}) {
  const message = status === "pending" ? "Consultando o Google Agenda…"
    : status === "error" ? "Não foi possível atualizar os eventos do Google Agenda." : null;
  return (
    <DayList id="planejamento" title={teamView ? "Agenda da equipe" : "Minha agenda"}
      notice={agenda && <>
        {message && !!items.length && <p role="status" className={styles.sideEmpty}>{message}</p>}
        <div className="flex flex-wrap gap-3">
          <Link className={styles.more} href={"/agenda?vista=programacao&data=" + firstDay}>Programação</Link>
          <Link className={styles.more} href={"/agenda?vista=dia&data=" + firstDay}>Abrir agenda <ArrowRight size={15}/></Link>
        </div>
      </>}
      empty={message ?? "Nenhum compromisso previsto para este período."}>
      {planningRows({ items, today, agenda })}
    </DayList>
  );
}

async function ConnectedPanel({ source, ...props }: PanelProps & { source: GoogleSchedule }) {
  const { status, entries } = await source;
  const items = status === "ok" ? withGoogleAgenda(props.items, entries, props.today) : props.items;
  return <Panel {...props} items={items} status={status}/>;
}

export function AgendaPanel({ source, refreshReturns, ...props }: PanelProps & {
  source: GoogleSchedule | null;
  refreshReturns: boolean;
}) {
  return <>
    {(refreshReturns || source) && <DayRefresh/>}
    {source ? (
      <Suspense fallback={<Panel {...props} status="pending"/>}>
        <ConnectedPanel {...props} source={source}/>
      </Suspense>
    ) : <Panel {...props}/>}
  </>;
}
