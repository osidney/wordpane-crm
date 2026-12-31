"use client";

import { useEffect, useRef, useState } from "react";
import { Bell, Check, CircleCheck, CircleDashed, Clock3, Eye, RefreshCw, Video, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { meetingNoticesPatchSchema, type MeetingNoticeOptions } from "@/lib/meeting-notices";
import { AgendaHours } from "./agenda-hours";
import { AgendaLayout } from "./agenda-panel";
import { AgendaPreview } from "./agenda-preview";
import { agendaPatch, validRoomLink, type AgendaSettings } from "./agenda-settings-model";
import { AgendaMeetings, RoomSummary, type ConnectionStatus } from "./agenda-meetings";
import { ConnectorCredentials } from "./connector-credentials";
import { MeetingNoticesCard } from "./meeting-notices";
import styles from "./agenda-client.module.css";

const tabs = [
  { key: "hours", label: "Disponibilidade", icon: Clock3, hash: "#disponibilidade" },
  { key: "meetings", label: "Reuniões", icon: Video, hash: "#reunioes" },
  { key: "confirmations", label: "Confirmações", icon: Bell, hash: "#lembretes" },
  { key: "team", label: "Equipe e funil", icon: Workflow, hash: "#equipe" },
] as const;
type Tab = (typeof tabs)[number]["key"];
type Result = { settings: AgendaSettings; noticeOptions?: MeetingNoticeOptions };
type GoogleResult = "success" | "error";

export function AgendaClient({ googleResult }: { googleResult?: GoogleResult }) {
  const [data, setData] = useState<Result | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const res = await fetch("/api/calendar/settings?include=notices", { signal: controller.signal }).catch(() => null);
      const cfg = res?.ok ? await res.json().catch(() => null) as Result | null : null;
      if (controller.signal.aborted) return;
      if (cfg?.settings) setData(cfg);
      else setFailed(true);
    })();
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className={styles.workspace} data-agenda-settings="">
      {data ? <Editor initial={data.settings} options={data.noticeOptions ?? null} googleResult={googleResult} />
        : failed ? <div className={styles.banner} role="alert">
          Não foi possível carregar as configurações da Agenda.
          <Button variant="outline" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>
            <RefreshCw size={15} /> Tentar novamente
          </Button>
        </div> : <p role="status" className="text-sm text-text-2">Carregando Agenda…</p>}
    </section>
  );
}

function Editor({ initial, options, googleResult }: {
  initial: AgendaSettings; options: MeetingNoticeOptions | null; googleResult?: GoogleResult;
}) {
  const [settings, setSettings] = useState(initial);
  const [baseline, setBaseline] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [credentialsBusy, setCredentialsBusy] = useState(false);
  const [connection, setConnection] = useState<ConnectionStatus | null>(null);
  const [oauth, setOauth] = useState(googleResult);
  const [revision, setRevision] = useState(0);
  const [hoursKey, setHoursKey] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState<Tab>(googleResult ? "meetings" : "hours");
  const notices = settings.meetingNotices;
  const canManage = !!options;
  const hasNotices = canManage && !!notices;
  const busy = saving || credentialsBusy;
  const changes = agendaPatch(baseline, settings, options);
  const dirty = Object.keys(changes).length > 0;
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!googleResult) return;
    const here = new URL(window.location.href);
    here.searchParams.delete("google");
    if (!here.hash) here.hash = "reunioes";
    window.history.replaceState(window.history.state, "", here);
  }, [googleResult]);

  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash;
      const next = tabs.find(t => t.hash === hash)?.key ?? "hours";
      setTab(hasNotices || next === "meetings" ? next : "hours");
      setExpanded(false);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, [hasNotices]);

  useEffect(() => {
    if (tab === "confirmations" && !expanded && window.location.hash === "#lembretes") {
      document.getElementById("lembretes")?.focus({ preventScroll: true });
    }
  }, [tab, expanded]);

  useEffect(() => {
    if (!dirty || credentialsBusy) return;
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true; }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, credentialsBusy]);

  function scrollTop() {
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  }

  function select(next: Tab) {
    const hash = tabs.find(t => t.key === next)?.hash;
    if (hash) window.history.replaceState(window.history.state, "", hash);
    setTab(next);
    setExpanded(false);
    scrollTop();
  }

  function preview(show: boolean) {
    setExpanded(show);
    scrollTop();
  }

  function patch(next: Partial<AgendaSettings>) {
    if (next.connector) {
      setOauth(undefined);
      setConnection(null);
    }
    setSettings(current => ({ ...current, ...next }));
    setFeedback(null);
    setError(null);
  }

  async function save() {
    if (busy || !dirty) return;
    setError(null);
    setFeedback(null);
    if (settings.connector === "enlace-fijo" && (changes.connector || changes.meetingLink !== undefined)
        && !validRoomLink(settings.meetingLink)) {
      select("meetings");
      setError("Informe um link válido com https:// ou deixe o campo em branco para agendar sem link.");
      return;
    }
    // A autorização do Google abre outra página. Salve o restante sem ativar uma sala ainda não conectada.
    const pendingRoom = changes.connector && changes.connector !== "enlace-fijo"
      && (connection?.connector !== changes.connector || connection.state !== "connected");
    const payload = { ...changes };
    if (pendingRoom) {
      delete payload.connector;
      if (!Object.keys(payload).length) {
        select("meetings");
        setError("Conecte a conta antes de ativar esta sala. A sala anterior continua em uso.");
        return;
      }
    }
    if (changes.meetingNotices) {
      const validation = meetingNoticesPatchSchema.safeParse(changes.meetingNotices);
      if (!validation.success) {
        select("confirmations");
        setError(validation.error.issues[0]?.message ?? "Revise os avisos da reunião.");
        return;
      }
    }
    setSaving(true);
    try {
      const res = await fetch("/api/calendar/settings", {
        method: "PUT", headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.settings) {
        setError(data?.error?.message ?? "Não foi possível salvar. Revise os campos e tente novamente.");
        return;
      }
      setSettings(pendingRoom ? { ...data.settings, connector: settings.connector } : data.settings);
      setBaseline(data.settings);
      if (pendingRoom) select("meetings");
      setFeedback(pendingRoom ? "Demais alterações salvas. Conecte a conta para ativar a nova sala." : "Alterações salvas");
      setRevision(n => n + 1);
    } catch {
      setError("Não foi possível salvar. Confira sua conexão e tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  const showNotices = tab === "confirmations" || tab === "team";
  const googleMessage = oauth === "success" ? "Google Agenda conectado. As reuniões usarão o Google Meet."
    : "A autorização do Google não foi concluída. Confira as credenciais e tente novamente.";
  return (
    <div ref={top} className={styles.editor}>
      {!expanded && <>
        <PageHeader variant="standard" className={styles.header}
          title={<>Agenda <span className={styles.badge}>Ativa</span></>}
          description="Defina quando e como os clientes podem agendar reuniões."
          actions={<>
            <Button variant="outline" disabled={busy} onClick={() => preview(true)}>
              <Eye size={16} aria-hidden /> Ver como cliente
            </Button>
            {canManage && <Button disabled={busy} onClick={() => void save()} aria-disabled={!dirty || busy}>
              <Check size={16} aria-hidden />{saving ? "Salvando…" : feedback && !dirty ? "Salvo" : "Salvar alterações"}
            </Button>}
          </>}
        />
        <div className={styles.tabs} role="group" aria-label="Configurações da Agenda">
          {tabs.map(({ key, label, icon: Icon }) => {
            if (!hasNotices && (key === "team" || key === "confirmations")) return null;
            return <button key={key} type="button" aria-pressed={tab === key} disabled={busy}
              onClick={() => select(key)}><Icon size={16} aria-hidden />{label}</button>;
          })}
        </div>
        {tab === "meetings" && (oauth === "error" || (oauth === "success" && settings.connector === "google"
          && connection?.connector === "google" && connection.state === "connected")) && <p className={styles.banner}
          role={oauth === "error" ? "alert" : "status"}>{googleMessage}</p>}
        {dirty && feedback && <p className={styles.banner} role="status">{feedback}</p>}
        {error && <p className={styles.banner} role="alert">{error}</p>}
        {!canManage && <p className={styles.banner} role="status">Seu perfil permite consultar as configurações e os horários salvos.</p>}
      </>}
      <div hidden={!expanded && showNotices}>
        <AgendaLayout expanded={expanded} side={<>
          <AgendaPreview key={revision} settings={settings} readOnly={!canManage} smtpEnabled={options?.smtpEnabled}
            expanded={expanded} onPreview={() => preview(true)} onBack={() => preview(false)} />
          {!expanded && tab === "hours" && canManage &&
            <RoomSummary settings={settings} status={connection} onOpen={() => select("meetings")} />}
        </>}>
          <fieldset disabled={busy || !canManage} hidden={tab !== "hours"} className={styles.stack}>
            <AgendaHours key={hoursKey} settings={settings} patch={patch} />
          </fieldset>
          <div hidden={tab !== "meetings"} className={styles.stack}>
            <fieldset className={styles.stack} disabled={busy || !canManage}>
              <AgendaMeetings settings={settings} patch={patch} />
            </fieldset>
            {canManage && settings.connector !== "enlace-fijo" && (
              <fieldset className="min-w-0" disabled={saving}>
                <ConnectorCredentials key={settings.connector} connector={settings.connector}
                  pendingChanges={Object.keys(changes).some(k => k !== "connector")}
                  active={baseline.connector === settings.connector}
                  onBusy={setCredentialsBusy} onStatus={setConnection}
                  onUpdated={() => { setRevision(n => n + 1); setOauth(undefined); setFeedback(null); setError(null); }} />
              </fieldset>
            )}
          </div>
        </AgendaLayout>
      </div>
      {!expanded && showNotices && options && notices && (
        <fieldset disabled={busy} className="min-w-0">
          <MeetingNoticesCard tab={tab} settings={settings} options={options} notices={notices}
            minutes={settings.reminderMinutes ?? []}
            onChange={next => patch({ meetingNotices: { ...notices, ...next } })}
            onMinutes={reminderMinutes => patch({ reminderMinutes })} />
        </fieldset>
      )}
      {!expanded && canManage && <div className={styles.footer}>
        <span role="status">{dirty ? <CircleDashed size={15} /> : <CircleCheck size={15} />}
          {dirty ? "Alterações não salvas" : feedback || "Configurações salvas"}</span>
        {dirty && <Button size="sm" variant="ghost" disabled={busy} onClick={() => {
          setHoursKey(n => n + 1); setSettings(baseline); setFeedback(null); setError(null);
        }}>Descartar alterações</Button>}
      </div>}
    </div>
  );
}
