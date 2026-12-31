"use client";

import { CalendarCheck, Check, History, RefreshCw, UserX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useEvents } from "@/components/use-events";
import { meetingProgress, meetingTime, type MeetingHistory } from "@/lib/meeting-progress";

const channels: Record<string, string> = {
  chat: "Conversa", email: "E-mail", mailbox: "Caixa de e-mail", team: "Equipe", pipeline: "Funil", legacy: "Registro anterior",
};
const kinds: Record<string, string> = {
  confirmed: "Confirmação de agendamento", rescheduled: "Reagendamento", cancelled: "Cancelamento",
  reminder: "Lembrete", attendance: "Confirmação de presença", invitation: "Convite", attended: "Reunião realizada",
};
const statuses: Record<string, string> = {
  pending: "Na fila", sending: "Em andamento", sent: "Enviado", failed: "Falhou",
  uncertain: "Sem confirmação de envio", skipped: "Não enviado",
};

export function NoticeList({ meeting }: { meeting: MeetingHistory }) {
  if (!meeting.notices.length) return <p className="text-sm text-text-3">Nenhum aviso registrado.</p>;
  return <ol className="divide-y">
    {meeting.notices.map((notice, index) => {
      const { kind, minutes, channel, status } = notice;
      const reminder = kind === "reminder" && !!minutes;
      return <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {kinds[kind] ?? "Atualização"}
            {reminder && " · " + (minutes % 60 === 0 ? minutes / 60 + " h" : minutes + " min") + " antes"}
          </p>
          <p className="text-xs text-text-3">
            {channels[channel] ?? "Agenda"}
            {notice.updated !== null && " · " + meetingTime(notice.updated, meeting.timezone)}
          </p>
          {notice.start !== meeting.start && <p className="text-xs text-text-3">Horário anterior · {meetingTime(notice.start, meeting.timezone)}</p>}
        </div>
        <span className={status === "sent" ? "text-xs font-semibold text-success-text" :
          status === "failed" || status === "uncertain" ? "text-xs font-semibold text-warning-text" : "text-xs text-text-2"}>
          {channel === "pipeline" && status === "sent" ? "Concluído" :
            channel === "pipeline" && status === "skipped" ? "Sem alteração" :
            channel === "pipeline" && status === "uncertain" ? "Verificar no funil" :
            statuses[status] ?? "Sem informação"}
        </span>
        {notice.guidance && <p className="w-full rounded-lg bg-subtle px-3 py-2 text-xs leading-relaxed text-text-2">{notice.guidance}</p>}
      </li>;
    })}
  </ol>;
}

function Outcome({ meeting }: { meeting: MeetingHistory }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<"realizada" | "no_show" | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  async function register(status: "realizada" | "no_show") {
    if (busy || result) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/bookings/" + encodeURIComponent(meeting.id), {
        method: "PATCH", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "status", status, scheduledAtUtc: new Date(meeting.start).toISOString() }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => null);
        setError(err?.error?.message || "Não foi possível registrar o desfecho. Atualize os dados.");
        return;
      }
      setResult(status);
      router.refresh();
    } catch {
      setError("Não foi possível confirmar o registro. Atualize os dados antes de tentar novamente.");
    } finally {
      setBusy(false);
    }
  }
  const editable = meeting.writable && meeting.status === "agendada" && !result;
  return <section className="space-y-2 rounded-xl border bg-subtle p-4">
    <h3 className="break-words font-semibold">{meeting.title}</h3>
    <p className="text-sm text-text-2">{meetingTime(meeting.start, meeting.timezone)} · {meeting.timezone}</p>
    <p role="status" className="text-sm font-medium text-brand-text">
      {meetingProgress({ ...meeting, status: result ?? meeting.status }, now)}
    </p>
    {meeting.confirmed && meeting.start <= now && meeting.status !== "cancelada" &&
      <p className="text-xs text-text-3">O cliente confirmou presença antes da reunião.</p>}
    {editable && now < meeting.start && <p className="text-xs text-text-3">Registre o desfecho a partir do horário da reunião.</p>}
    {editable && now >= meeting.start && (
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => void register("realizada")}><Check size={15} /> Compareceu</Button>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void register("no_show")}><UserX size={15} /> Não compareceu</Button>
      </div>
    )}
    {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
  </section>;
}

export function MeetingHistoryPanel({ id, showOutcome = false }: { id: string; showOutcome?: boolean }) {
  const [data, setData] = useState<MeetingHistory | null>(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const refresh = () => setReload(n => n + 1);
  useEvents({ onBookingUpdated: ({ bookingId }) => { if (bookingId === id) refresh(); }, onReconnect: refresh });
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/bookings/" + encodeURIComponent(id) + "/notices", { signal: controller.signal, cache: "no-store" })
      .then(async res => {
        if (!res.ok) throw new Error();
        const history: MeetingHistory = await res.json();
        if (!controller.signal.aborted) { setData(history); setError(false); }
      }).catch(() => {
        if (!controller.signal.aborted) { setData(null); setError(true); }
      });
    return () => controller.abort();
  }, [id, reload]);

  return <div className="space-y-3">
    {showOutcome && data?.id === id && <Outcome key={data.start} meeting={data} />}
    <section>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><History size={16} aria-hidden /> Histórico de avisos</h3>
        <Button variant="ghost" size="sm" aria-label="Atualizar avisos" onClick={refresh}><RefreshCw size={14} /></Button>
      </div>
      {error ? <p className="text-sm text-danger-text" role="alert">Não foi possível consultar a reunião. Atualize os avisos.</p> :
        data?.id === id ? <NoticeList meeting={data} /> : <p role="status" className="text-sm text-text-3">Consultando avisos…</p>}
    </section>
  </div>;
}

export function MeetingDetails({ id, closeHref }: { id: string; closeHref?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(!!closeHref);
  function close() {
    setOpen(false);
    if (closeHref) router.replace(closeHref, { scroll: false });
  }
  return <>
    {!closeHref && <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
      <CalendarCheck size={15} aria-hidden /> Presença e avisos
    </Button>}
    {open && <CrmDialog title="Detalhes da reunião" icon={CalendarCheck} onClose={close}>
      <MeetingHistoryPanel key={id} id={id} showOutcome />
    </CrmDialog>}
  </>;
}
