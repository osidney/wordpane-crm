"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, ArrowRight, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight,
  Clock3, Eye, Globe, LoaderCircle, RefreshCw, Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  addMonths, groupSlotsByDay, hhmm, longDayLabel, monthWeeks, rangeLabel,
  startOfMonth, wallClock, weekdayShortNames,
} from "@/lib/time/calendar";
import { addDaysISO, todayInTz, type SlotUtc } from "@/lib/time/slots";
import type { AgendaSettings } from "./agenda-settings-model";
import { MeetingConfirmationPreview } from "./meeting-notices";
import styles from "./agenda-preview.module.css";

type PreviewProps = {
  settings: AgendaSettings;
  expanded: boolean;
  onPreview: () => void;
  onBack: () => void;
  readOnly?: boolean;
  smtpEnabled?: boolean;
};

type Availability = { from: string; to: string; slots: SlotUtc[] };
const platforms = { google: "Google Meet", zoom: "Zoom", "enlace-fijo": "Link fixo" };

function CalendarArt() {
  return (
    <svg className={styles.art} viewBox="0 0 96 96" aria-hidden>
      <g transform="rotate(10 49 49)">
        <rect x="17" y="22" width="62" height="55" rx="10" fill="#042c25" opacity=".45"/>
        <rect x="15" y="18" width="62" height="55" rx="10" fill="#9ee4c3"/>
        <rect x="15" y="15" width="62" height="55" rx="10" fill="#f3fff9"/>
        <path d="M15 32V25Q15 15 25 15H67Q77 15 77 25V32Z" fill="#37d38c"/>
        <g fill="none" strokeLinecap="round">
          <path d="M30 12v10M62 12v10" stroke="#08875d" strokeWidth="7"/>
          <path d="M29 10v11M61 10v11" stroke="#b5f9d8" strokeWidth="5"/>
          <path d="M26 41h5m8 0h5m8 0h5m8 0h2M26 51h5m8 0h5m8 0h5M26 60h5m8 0h5" stroke="#a4d4c1" strokeWidth="4"/>
        </g>
        <rect x="36" y="46" width="11" height="10" rx="3" fill="#0ea775"/>
      </g>
      <circle cx="68" cy="68" r="16.5" fill="#078253" stroke="#abffda" strokeWidth="2"/>
      <path d="M61 68l5 5 9-10" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M9 12l1.8 5L16 19l-5.2 1.7L9 26l-1.7-5.3L2 19l5.3-2zM85 34l1.5 4.5L91 40l-4.5 1.5L85 46l-1.5-4.5L79 40l4.5-1.5Z" fill="#89ecbb"/>
    </svg>
  );
}

export function AgendaPreview(props: PreviewProps) {
  const { settings, expanded, readOnly, onBack } = props;
  const { weeklyHours, slotMinutes, bufferMinutes, minNoticeHours, maxDaysAhead, timezone, connector } = settings;
  // Só mudanças que afetam o cálculo invalidam a seleção e consultam a agenda.
  const payload = JSON.stringify({
    weeklyHours, slotMinutes, bufferMinutes, minNoticeHours, maxDaysAhead, timezone: timezone.trim(), connector,
  });
  const room = connector === "enlace-fijo" && !settings.meetingLink?.trim() ? "Sem link" : platforms[connector];

  return (
    <div className={styles.preview} data-expanded={expanded}>
      {expanded && <div className={styles.bar}>
        <Button type="button" variant="outline" onClick={onBack}><ArrowLeft size={16} />Voltar aos ajustes</Button>
        <span><Eye size={15} />Simulação</span>
      </div>}
      <Card className={styles.panel}>
        <div className={styles.hero}>
          <CalendarArt />
          <div className={styles.eyebrow}>
            {expanded ? <CalendarDays size={14} /> : <Eye size={14} />}
            {expanded ? "Agendamento" : "Prévia do cliente"}
          </div>
          <h2>Reunião comercial</h2>
          <div className={styles.meta}>
            <Clock3 size={14} />{slotMinutes} min <i /><Video size={14} />{room}
          </div>
        </div>
        <AvailabilityPanel key={String(!!readOnly) + payload} {...props} payload={payload} />
      </Card>
    </div>
  );
}

function AvailabilityPanel(props: PreviewProps & { payload: string }) {
  const { readOnly, payload, settings: { connector, timezone, maxDaysAhead } } = props;
  const [data, setData] = useState<Availability | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const url = "/api/calendar/availability";
        const res = await fetch(readOnly ? url : url + "/preview", {
          signal: abort.signal,
          cache: "no-store",
          ...(!readOnly && {
            method: "POST", headers: { "Content-Type": "application/json" }, body: payload,
          }),
        });
        if (abort.signal.aborted) return;
        if (!res.ok) {
          if (res.status === 403) return setError("Seu perfil não permite consultar a disponibilidade.");
          if (res.status === 422) return setError("Revise os horários e as regras de disponibilidade.");
          throw new Error();
        }
        const result: Availability = await res.json();
        if (abort.signal.aborted) return;
        const from = result.from ?? todayInTz(new Date(), timezone.trim());
        setData({ ...result, from, to: result.to ?? addDaysISO(from, maxDaysAhead) });
      } catch {
        if (!abort.signal.aborted) {
          setError(connector === "google"
            ? "Não foi possível verificar a disponibilidade. Confira a conexão com o Google Agenda."
            : "Não foi possível consultar os horários disponíveis.");
        }
      }
    }, 350);
    return () => { window.clearTimeout(timer); abort.abort(); };
  }, [payload, readOnly, retry, connector, timezone, maxDaysAhead]);

  if (error) return <div className={styles.status} role="alert">
    {error}
    <Button type="button" size="sm" variant="outline" onClick={() => { setError(""); setRetry(n => n + 1); }}>
      <RefreshCw size={14} />Tentar novamente
    </Button>
  </div>;
  if (!data) return <div className={styles.status} role="status">
    <LoaderCircle className="animate-spin" size={19} />Consultando horários…
  </div>;
  return <Calendar {...props} data={data} />;
}

function Calendar({ data, settings, expanded, onPreview, smtpEnabled }: PreviewProps & { data: Availability }) {
  const timezone = settings.timezone.trim();
  const zoneName = timezone === "America/Sao_Paulo" ? "Brasília" : timezone.split("/").at(-1)?.replaceAll("_", " ");
  const days = useMemo(() => new Map(groupSlotsByDay(data.slots.map(slot => {
    const { day, minutes } = wallClock(slot.startUtc, timezone);
    return { ...slot, dayIso: day, time: hhmm(minutes) };
  }))), [data, timezone]);
  const [cursor, setCursor] = useState(() => days.keys().next().value ?? data.from);
  const [selected, setSelected] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  // Voltar aos ajustes preserva o horário selecionado, mas encerra a simulação.
  if (!expanded && done) setDone(false);
  const month = startOfMonth(cursor);
  const slots = days.get(cursor) ?? [];
  const choice = slots.find(slot => slot.startUtc === selected);
  const label = longDayLabel(cursor).replace("-feira", "");
  const zone = <div className={styles.zone}><Globe size={14} />Horário de {zoneName}</div>;

  function navigate(delta: number) {
    const next = addMonths(month, delta);
    setCursor([...days.keys()].find(d => startOfMonth(d) === next) ?? next);
    setSelected(null);
  }

  if (expanded && done && choice) {
    return <div className={styles.review}>
      <CalendarCheck size={30} className={styles.tick} />
      <h3 role="status">Agendamento simulado</h3>
      <strong>{rangeLabel("dia", cursor)} às {choice.time}</strong>
      {zone}
      <small>Nenhum horário foi reservado e nenhuma mensagem foi enviada.</small>
      {settings.meetingNotices && <div className={styles.message}>
        <MeetingConfirmationPreview settings={settings} instant={choice.startUtc} smtpEnabled={!!smtpEnabled} />
      </div>}
      <Button type="button" variant="outline" onClick={() => { setDone(false); setSelected(null); }}>
        <CalendarDays size={16} />Escolher outro horário
      </Button>
    </div>;
  }

  return <div className={styles.calendar}>
    <div>
      <div className={styles.bar}>
        <strong aria-live="polite">{rangeLabel("mes", month)}</strong>
        <div className={styles.nav}>
          <button type="button" aria-label="Mês anterior" disabled={month <= startOfMonth(data.from)} onClick={() => navigate(-1)}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Próximo mês" disabled={month >= startOfMonth(data.to)} onClick={() => navigate(1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className={styles.month}>
        {weekdayShortNames().map(name => <span key={name}>{name}</span>)}
        {monthWeeks(month).flat().map(iso => startOfMonth(iso) !== month
          ? <span key={iso} />
          : <button key={iso} type="button" disabled={!days.has(iso)} aria-label={longDayLabel(iso)}
              aria-pressed={iso === cursor && days.has(iso)} onClick={() => { setCursor(iso); setSelected(null); }}>
              {Number(iso.slice(-2))}
            </button>)}
      </div>
    </div>
    <div className={styles.options} aria-live="polite">
      {slots.length ? <>
        <div className={styles.bar}>
          <h3>{label}</h3>
          <small>{slots.length} {slots.length === 1 ? "horário" : "horários"}</small>
        </div>
        <div className={styles.times}>
          {slots.map(slot => <button key={slot.startUtc} type="button" aria-pressed={slot === choice}
            onClick={() => setSelected(slot === choice ? null : slot.startUtc)}>{slot.time}</button>)}
        </div>
      </> : <p>{days.size ? "Sem horários disponíveis neste mês." : "Sem horários livres no período configurado."}</p>}
      {zone}
      {choice && <Button type="button" className="mt-3 w-full" onClick={() => expanded ? setDone(true) : onPreview()}>
        {expanded ? "Confirmar às " + choice.time : <>Ver como cliente <ArrowRight size={15} /></>}
      </Button>}
    </div>
  </div>;
}
