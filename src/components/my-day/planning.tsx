import { RecordChips } from "@/components/record-labels";
import { ChannelBadge } from "@/components/channel-badge";
import type { AgendaEntry } from "@/server/agenda/events";
import styles from "./day.module.css";
import Link from "next/link";
import { dayHref } from "@/lib/my-day";
import { ChevronRight, CircleDollarSign, ClipboardList, FileText, ListChecks, LockKeyhole, Mail, Megaphone, Phone, ScanSearch, Video } from "lucide-react";

export type PlannedItem = {
  id: string;
  leadId?: string;
  kind: string;
  overdue?: boolean;
  title: string;
  detail: string;
  day: string;
  time: string;
  href: string;
  meeting?: { status: string; agendaHref: string };
  google?: { status: string; masked: boolean; endTime?: string };
};
export function PeriodNav({ horizon, team = false }: { horizon: number; team?: boolean }) {
  return (
    <nav aria-label="Período do Meu dia" className={styles.periods}>
      {[0, 7, 30].map((days) => (
        <Link
          key={days}
          href={dayHref(days, team)}
          aria-current={days === horizon ? "page" : undefined}
        >
          {days ? "Próximos " + days + " dias" : "Hoje"}
        </Link>
      ))}
    </nav>
  );
}
export function dayLabel(day: string, full = false) {
  return new Intl.DateTimeFormat("pt-BR", {
    ...(full ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(day + "T12:00:00Z"));
}
const activityTypes = {
  "Minha ação": { icon: ListChecks, tone: "action" },
  "Minha tarefa": { icon: ClipboardList, tone: "task" },
  "Ação da equipe": { icon: ListChecks, tone: "action" },
  "Tarefa da equipe": { icon: ClipboardList, tone: "task" },
  "Minha reunião": { icon: Video, tone: "meeting" },
  "Reunião da equipe": { icon: Video, tone: "meeting" },
  "Cobrança": { icon: CircleDollarSign, tone: "billing" },
  "Proposta": { icon: FileText, tone: "action" },
  "Campanha": { icon: Megaphone, tone: "other" },
  "E-mail agendado": { icon: Mail, tone: "meeting" },
  "Prospecção": { icon: ScanSearch, tone: "other" },
};

export function sortPlannedItems(items: PlannedItem[]) {
  return [...items].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.time.localeCompare(b.time) ||
      a.title.localeCompare(b.title, "pt-BR"),
  );
}

// A agenda compartilhada entra apenas na exibição, sem alterar as métricas pessoais.
export function withGoogleAgenda(local: PlannedItem[], entries: AgendaEntry[], today: string) {
  const external: PlannedItem[] = entries.filter(e => e.kind === "google").map(e => ({
    id: e.id,
    kind: "Google Agenda",
    title: e.privateEvent ? e.status : e.name,
    detail: "",
    day: e.day,
    time: e.allDay ? "" : e.time,
    href: "/agenda?vista=dia&data=" + e.day + "&tipo=google#google-" + encodeURIComponent(e.id),
    google: { status: e.status, masked: !!e.privateEvent, endTime: e.endTime },
  }));
  if (!external.length) return local;
  const pinned = (e: PlannedItem) => e.day === today && !e.time && e.google?.status === "Ocupado";
  return [...external.filter(pinned), ...sortPlannedItems([...local, ...external.filter(e => !pinned(e))])];
}

export function planningRows({
  items,
  today,
  agenda,
}: {
  items: PlannedItem[];
  today: string;
  agenda: boolean;
}) {
  return items.map(r => {
    const { icon: Icon, tone } = activityTypes[r.kind as keyof typeof activityTypes] ?? { icon: Phone, tone: "other" };
    const date = r.day === today ? "Hoje" : r.day.slice(8) + "/" + r.day.slice(5, 7);
    const label = r.time || (r.google ? "Dia inteiro" : "Dia todo");
    const until = r.time && r.google?.endTime;
    const stamp = <time dateTime={r.day}>{label}{until && <small><span className="sr-only">até </span>{until}</small>}{r.day !== today && <small>{date}</small>}</time>;
    return (
      <li key={r.kind + r.id} className={styles.planned}>
        {agenda ? <Link className={styles.stamp} href={r.meeting?.agendaHref ?? "/agenda?vista=dia&data=" + r.day} prefetch={false}
          aria-label={"Abrir agenda de " + dayLabel(r.day) + " · " + label + (until ? " até " + until : "")}>{stamp}</Link>
          : <span className={styles.stamp}>{stamp}</span>}
        <Link className={styles.row} href={r.href} prefetch={r.google ? false : null} data-tone={r.google ? "meeting" : tone}>
          {r.google ? <span className={styles.googleIcon} aria-hidden><ChannelBadge channel="google" className="size-6"/></span>
            : <span className={styles.ico}><Icon size={17} aria-hidden /></span>}
          <span className={styles.copy}><b>{r.title}</b><small>{r.kind}{r.detail && " · " + r.detail}</small>
            {r.href.startsWith("/tarefas?tarefa=") ? <RecordChips kind="task" id={r.id}/> : r.href.startsWith("/pipeline?oferta=") ? <RecordChips kind="lead" id={r.leadId ?? r.id}/> : null}
          </span>
          {r.google ? (r.google.masked ? <span className={styles.tag} title="Detalhes ocultos"><LockKeyhole size={13} aria-label="Detalhes ocultos"/></span>
            : r.title !== r.google.status && <span className={styles.tag}>{r.google.status}</span>)
            : r.meeting ? <span className={r.meeting.status === "Desfecho pendente" ? styles.late : styles.tag}>
              {r.meeting.status === "Presença confirmada" ? "Confirmada" : r.meeting.status === "No horário da reunião" ? "Agora" : "Pendente"}
            </span>
            : r.overdue ? <span className={styles.late}>{r.kind === "Cobrança" ? "Vencida" : r.kind.includes("tarefa") ? "Atrasada" : "Em atraso"}</span>
            : <span className={styles.tag}>Agendado</span>}
          <ChevronRight size={15} aria-hidden />
        </Link>
      </li>
    );
  });
}
