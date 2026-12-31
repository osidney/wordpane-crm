"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Bell, BellOff, CalendarClock, CalendarDays, CalendarPlus, CalendarX, Check,
  CheckCheck, Clock3, Columns3, Eye, Info, Link2, Mail, MessageCircle,
  Paperclip, Send, Users, Video, Workflow, type LucideIcon,
} from "lucide-react";
import { formFieldClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  isLaterStage, meetingNoticesPatchSchema, normalizeMeetingNotices, NOTICE_MESSAGE_MAX,
  type MeetingNotices, type MeetingNoticeOptions, type NoticeStage,
} from "@/lib/meeting-notices";
import {
  addDaysISO, expandWorkingDayToUtc, isValidTimeZone, partsInTz,
  timeInTz, todayInTz, weekdayKeyOf,
} from "@/lib/time/slots";
import { cn } from "@/lib/utils";
import { AgendaLayout, AgendaPanel } from "./agenda-panel";
import type { AgendaSettings } from "./agenda-settings-model";
import styles from "./meeting-notices.module.css";

const leadTimes = new Map([[15, "15 min"], [30, "30 min"], [60, "1 hora"], [1440, "1 dia"], [2880, "2 dias"]]);
const link = "font-semibold text-brand-text underline underline-offset-2";

type Props = {
  notices: Partial<MeetingNotices>;
  options: MeetingNoticeOptions;
  minutes: number[];
  onChange: (patch: Partial<MeetingNotices>) => void;
  onMinutes: (minutes: number[]) => void;
  tab: "confirmations" | "team";
  settings: AgendaSettings;
};

// Example only. This tab shows a message template, not a promise of availability.
type Schedule = Pick<AgendaSettings, "timezone" | "weeklyHours" | "minNoticeHours" | "maxDaysAhead" | "slotMinutes" | "bufferMinutes">;
function exampleInstant(settings: Schedule, now: Date) {
  const { timezone, weeklyHours, minNoticeHours, maxDaysAhead, slotMinutes, bufferMinutes } = settings;
  if (!isValidTimeZone(timezone)) return;
  const first = todayInTz(now, timezone);
  const earliest = now.getTime() + minNoticeHours * 3_600_000;
  for (let i = 0; i <= Math.min(60, maxDaysAhead); i++) {
    const date = addDaysISO(first, i);
    const weekday = weekdayKeyOf(date, timezone);
    if (!weekday) continue;
    const slots = expandWorkingDayToUtc(date, weeklyHours[weekday] ?? [], timezone, slotMinutes, bufferMinutes);
    const sample = slots.find(slot => Date.parse(slot.startUtc) >= earliest);
    if (sample) return sample.startUtc;
  }
}

type PreviewProps = {
  settings: AgendaSettings;
  smtpEnabled: boolean;
  instant?: string;
};

export function MeetingConfirmationPreview({ settings, smtpEnabled, instant }: PreviewProps) {
  const current = normalizeMeetingNotices(settings.meetingNotices);
  const [mail, setMail] = useState(() => !current.chat && current.email);
  const { connector, meetingLink, timezone, slotMinutes } = settings;
  const hasLink = connector !== "enlace-fijo" || !!meetingLink?.trim();
  const room = connector === "google" ? "Google Meet" : connector === "zoom" ? "Zoom" : "Link fixo";
  const timeZoneLabel = timezone === "America/Sao_Paulo" ? "Brasília" : timezone.split("/").at(-1)?.replaceAll("_", " ");
  const emailEnabled = current.email && smtpEnabled;
  const enabled = mail ? current.email : current.chat;
  const showButtons = mail || current.buttons;
  const example = instant && Number.isFinite(Date.parse(instant)) && isValidTimeZone(timezone)
    ? partsInTz(instant, timezone) : null;
  return (
    <div className={styles.preview}>
      <div className={styles.channels} role="group" aria-label="Canal da prévia">
        <button type="button" aria-pressed={!mail} onClick={() => setMail(false)}>
          <MessageCircle size={14} aria-hidden />WhatsApp
        </button>
        <button type="button" aria-pressed={mail} onClick={() => setMail(true)}>
          <Mail size={14} aria-hidden />E-mail
        </button>
      </div>
      {!enabled ? (
        <p className={styles.info}><BellOff size={16} aria-hidden />A confirmação {mail ? "por e-mail" : "na conversa"} está desativada.</p>
      ) : mail && !smtpEnabled ? (
        <p className={styles.info}><Mail size={16} aria-hidden />Ative o SMTP para enviar confirmações por e-mail.</p>
      ) : !instant || !example ? (
        <p className={styles.info}><CalendarX size={16} aria-hidden />Não há um horário de exemplo com as regras atuais.</p>
      ) : (
        <>
          <div className={mail ? styles.email : styles.chat}>
            <div className={styles.bubble}>
              <div className={styles.content}>
                <strong>Reunião confirmada</strong>
                <p>Reunião comercial</p>
                <div className={styles.details}>
                  <div><CalendarDays size={14} aria-hidden />{example.weekday}, {example.date}</div>
                  <div><Clock3 size={14} aria-hidden />{example.time} às {timeInTz(new Date(Date.parse(instant) + slotMinutes * 60_000).toISOString(), timezone)} · {timeZoneLabel}</div>
                  {hasLink && <div><Video size={14} aria-hidden />{room}</div>}
                </div>
                {current.message && <p>{current.message}</p>}
                {!mail && emailEnabled && <p>Também enviamos os detalhes para m***@example.com.</p>}
                {mail && current.ics && <div className={styles.attachment}><Paperclip size={14} aria-hidden />reuniao.ics</div>}
                {!showButtons && (
                  <div className="space-y-1 text-brand-text">
                    {hasLink && <p>Entrar na reunião · https://example.com/sala</p>}
                    <p>Reagendar · https://example.com/reagendar</p>
                    <p>Cancelar reunião · https://example.com/cancelar</p>
                    <p>Confirmar presença · https://example.com/confirmar</p>
                  </div>
                )}
              </div>
              {showButtons && (
                <div className={styles.actions}>
                  {hasLink && <span><Video size={14} aria-hidden />Entrar na reunião</span>}
                  {(mail || !hasLink) && <span>Confirmar presença</span>}
                  <span>Reagendar</span>
                  <span>Cancelar reunião</span>
                </div>
              )}
            </div>
          </div>
          <p className={styles.hint}>Exemplo para um contato com e-mail cadastrado. Os links e as ações dependem da reserva e do canal.</p>
        </>
      )}
    </div>
  );
}

function ConfirmationPanel({ settings, smtpEnabled }: PreviewProps) {
  const [now] = useState(() => new Date());
  const { timezone, weeklyHours, minNoticeHours, maxDaysAhead, slotMinutes, bufferMinutes } = settings;
  const instant = useMemo(() => exampleInstant({
    timezone, weeklyHours, minNoticeHours, maxDaysAhead, slotMinutes, bufferMinutes,
  }, now), [timezone, weeklyHours, minNoticeHours, maxDaysAhead, slotMinutes, bufferMinutes, now]);
  return (
    <AgendaPanel icon={Eye} title="Prévia da confirmação">
      <div className={styles.body}>
        <MeetingConfirmationPreview settings={settings} smtpEnabled={smtpEnabled} instant={instant} />
      </div>
    </AgendaPanel>
  );
}

function Step({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail: string }) {
  return (
    <li>
      <span><Icon size={15} aria-hidden /></span>
      <div><strong>{title}</strong><p className={styles.hint}>{detail}</p></div>
    </li>
  );
}

function stageDescription(id: string, stage?: NoticeStage) {
  if (!id) return "Manter a etapa atual";
  return stage ? `Avançar para ${stage.name} · ${stage.funnelName}` : "Etapa indisponível";
}

function FunnelSettings({ current, onChange, stages }: {
  current: MeetingNotices; onChange: Props["onChange"]; stages: NoticeStage[];
}) {
  const confirmed = stages.find(s => s.id === current.confirmedStage);
  const later = stages.filter(s => isLaterStage(s, confirmed));
  return (
    <AgendaPanel icon={Columns3} title="Funil de vendas">
      <div className={styles.body}>
        <div className={styles.field}>
          <Label htmlFor="notice-confirmed">Ao confirmar presença</Label>
          <select className={formFieldClass} id="notice-confirmed" value={current.confirmedStage}
            onChange={e => {
              const next = stages.find(s => s.id === e.target.value);
              const attended = stages.find(s => s.id === current.attendedStage);
              onChange({ confirmedStage: e.target.value, attendedStage: attended && isLaterStage(attended, next) ? attended.id : "" });
            }}>
            <option value="">Não mover</option>
            {current.confirmedStage && !confirmed && <option disabled value={current.confirmedStage}>Etapa indisponível</option>}
            {stages.map(s => <option key={s.id} value={s.id}>{s.funnelName} · {s.name}</option>)}
          </select>
        </div>
        <div className={styles.field}>
          <Label htmlFor="notice-attended">Ao registrar comparecimento</Label>
          <select className={formFieldClass} id="notice-attended" value={current.attendedStage}
            onChange={e => onChange({ confirmedStage: current.confirmedStage, attendedStage: e.target.value })}>
            <option value="">Não mover</option>
            {current.attendedStage && !later.some(s => s.id === current.attendedStage) &&
              <option disabled value={current.attendedStage}>Etapa indisponível</option>}
            {later.map(s => <option key={s.id} value={s.id}>{s.funnelName} · {s.name}</option>)}
          </select>
        </div>
        <p className={styles.info}><Link2 size={16} aria-hidden />A negociação vinculada só avança para etapas abertas do mesmo funil. O avanço ao agendar depende da regra do agente.</p>
      </div>
    </AgendaPanel>
  );
}

export function MeetingNoticesCard({ notices, options, minutes, onChange, onMinutes, tab, settings }: Props) {
  const current = normalizeMeetingNotices(notices);
  const { stages, smtpEnabled } = options;
  const toggle = (field: Exclude<keyof MeetingNotices, "message" | "confirmedStage" | "attendedStage">,
    label: string, description?: string, disabled = false) => (
    <div className={cn(styles.setting, disabled && "text-text-3")}>
      <div>{label}{description && <p className={styles.hint}>{description}</p>}</div>
      <Switch label={label} size="sm" checked={current[field]} disabled={disabled}
        onCheckedChange={checked => onChange({ [field]: checked })} />
    </div>
  );

  if (tab === "team") {
    const confirmed = stages?.find(s => s.id === current.confirmedStage);
    const attended = stages?.find(s => s.id === current.attendedStage && isLaterStage(s, confirmed));
    const channels = [current.chat && "conversa", current.email && smtpEnabled && "e-mail"].filter(Boolean).join(" e ");
    const timeline = (
      <AgendaPanel icon={Workflow} title="Fluxo da reunião">
        <ol className={styles.steps}>
          <Step icon={CalendarPlus} title="Cliente agenda"
            detail={current.notifyTeam ? "Avisar o responsável no CRM" : "Sem aviso ao responsável"} />
          <Step icon={CalendarClock} title="Se a reunião mudar"
            detail={!current.changes ? "Sem aviso ao cliente" : channels ? "Avisar o cliente por " + channels : "Nenhum canal de confirmação ativo"} />
          {stages && (
            <>
              <Step icon={CheckCheck} title="Presença confirmada" detail={stageDescription(current.confirmedStage, confirmed)} />
              <Step icon={Users} title="Cliente compareceu" detail={stageDescription(current.attendedStage, attended)} />
            </>
          )}
        </ol>
      </AgendaPanel>
    );
    return (
      <AgendaLayout side={timeline}>
        <AgendaPanel icon={Users} title="Notificações da equipe">
          <div className={styles.list}>
            {toggle("notifyTeam", "Notificar o responsável no CRM", "Avisar a equipe sobre a reunião.")}
            {toggle("changes", "Avisar sobre reagendamentos e cancelamentos", "Informar o cliente pelos canais de confirmação ativos.")}
            <p className={styles.info}>
              <Info size={16} aria-hidden />
              <span>Para receber avisos neste dispositivo, ative “Reuniões e lembretes” em{" "}
                <Link href="/perfil" target="_blank" rel="noopener" className={link}>Meu perfil → Notificações&nbsp;↗</Link>
              </span>
            </p>
          </div>
        </AgendaPanel>
        {stages && <FunnelSettings current={current} stages={stages} onChange={onChange} />}
      </AgendaLayout>
    );
  }

  const choices = [...new Set([...leadTimes.keys(), ...minutes])].sort((a, b) => a - b);
  const status = <span className={styles.status} data-active={smtpEnabled}>SMTP {smtpEnabled ? "ativo" : "inativo"}</span>;
  const validation = meetingNoticesPatchSchema.safeParse({ message: notices.message });
  return (
    <AgendaLayout side={<ConfirmationPanel settings={settings} smtpEnabled={smtpEnabled} />}>
      <AgendaPanel icon={Send} title="Confirmação da reunião" id="lembretes" action={status}>
        <div className={styles.list}>
          {toggle("chat", "Confirmar na conversa", "Enviar a confirmação pelo canal de atendimento.")}
          {toggle("buttons", "Usar botões no WhatsApp com Uazapi", "Em outros canais, o cliente recebe o link no texto.", !current.chat && !current.reminderChat)}
          {toggle("email", "Enviar ao e-mail cadastrado", "Avisar na conversa quando o envio for aceito.")}
          {toggle("ics", "Anexar convite de calendário (.ics)", "Incluir um arquivo para salvar a reunião na agenda.", !current.email)}
          {toggle("askEmail", "Pedir o e-mail na conversa se faltar", "Solicitar o endereço antes de enviar o convite.", !current.email || !current.chat)}
          {(!smtpEnabled || options.canConfigureSmtp) && (
            <div className={styles.smtp}>
              {!smtpEnabled && <span>O envio por e-mail depende da ativação do SMTP.</span>}
              {options.canConfigureSmtp &&
                <Link className={link} href="/settings/smtp" target="_blank" rel="noopener">Configurar e-mail&nbsp;↗</Link>}
            </div>
          )}
        </div>
      </AgendaPanel>
      <AgendaPanel icon={Bell} title="Lembretes ao cliente">
        <div className={styles.list}>
          {toggle("reminderChat", "Lembrar na conversa")}
          {toggle("reminderEmail", "Lembrar por e-mail")}
          <fieldset className={styles.times}>
            <legend>Quanto tempo antes da reunião?</legend>
            <div>
              {choices.map(n => {
                const active = minutes.includes(n);
                return (
                  <button key={n} type="button" aria-pressed={active} disabled={!active && minutes.length >= 5}
                    onClick={() => onMinutes(active ? minutes.filter(v => v !== n) : [...minutes, n])}>
                    {active && <Check size={14} aria-hidden />}{leadTimes.get(n) ?? n + " min"}
                  </button>
                );
              })}
            </div>
            {!minutes.length && <p className={styles.hint}>Sem intervalo selecionado, nenhum lembrete será enviado.</p>}
            {!!minutes.length && !current.reminderChat && !current.reminderEmail &&
              <p className={styles.hint}>Para enviar lembretes, ative pelo menos um canal acima.</p>}
          </fieldset>
          <div className={styles.field}>
            <Label htmlFor="notice-message">Recado na confirmação (opcional)</Label>
            <Input id="notice-message" maxLength={NOTICE_MESSAGE_MAX} aria-describedby="notice-hint"
              aria-invalid={!validation.success} value={notices.message ?? ""}
              onChange={e => onChange({ message: e.target.value })}
              placeholder="Ex. Tenha sua proposta em mãos." />
            <div id="notice-hint" className={styles.count}>
              {validation.success
                ? <span>Uma linha, sem links. O CRM inclui data, hora e o link disponível.</span>
                : <span role="alert" className="text-danger-text">{validation.error.issues[0]?.message}</span>}
              <span>{notices.message?.length ?? 0}/{NOTICE_MESSAGE_MAX}</span>
            </div>
          </div>
        </div>
      </AgendaPanel>
      <p className={styles.hint}>Estas regras valem para reservas feitas pela IA ou por link. Em reuniões manuais, marque a confirmação automática para usar estes canais.</p>
    </AgendaLayout>
  );
}
