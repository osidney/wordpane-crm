"use client";

import Link from "next/link";
import { Bell, Check, Mail, MessageSquare, Workflow } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formFieldClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  isLaterStage, normalizeMeetingNotices, NOTICE_MESSAGE_MAX,
  type MeetingNotices, type MeetingNoticeOptions,
} from "@/lib/meeting-notices";
import { cn } from "@/lib/utils";
import hours from "./hours.module.css";

const leadTimes = new Map([[15, "15 min"], [30, "30 min"], [60, "1 hora"], [1440, "1 dia"], [2880, "2 dias"]]);
const link = "font-semibold text-brand-text underline underline-offset-2";
const hint = "text-xs leading-5 text-text-2";
const panel = "min-w-0 space-y-3 rounded-xl border border-border p-4";
const heading = "flex items-center gap-2 text-sm font-semibold [&>svg]:text-brand-text";

type Props = {
  notices: Partial<MeetingNotices>;
  options: MeetingNoticeOptions;
  minutes: number[];
  onChange: (patch: Partial<MeetingNotices>) => void;
  onMinutes: (minutes: number[]) => void;
};

export function MeetingNoticesCard({ notices, options, minutes, onChange, onMinutes }: Props) {
  const current = normalizeMeetingNotices(notices);
  const { stages } = options;
  const confirmed = stages?.find(s => s.id === current.confirmedStage);
  const later = stages?.filter(s => isLaterStage(s, confirmed));
  const choices = [...new Set([...leadTimes.keys(), ...minutes])].sort((a, b) => a - b);
  const toggle = (field: Exclude<keyof MeetingNotices, "message" | "confirmedStage" | "attendedStage">,
    label: string, disabled = false) => (
    <div className={cn("flex items-center justify-between gap-3 text-sm", disabled && "text-text-3")}>
      {label}
      <Switch label={label} size="sm" checked={current[field]} disabled={disabled}
        onCheckedChange={checked => onChange({ [field]: checked })} />
    </div>
  );

  return (
    <Card id="lembretes" tabIndex={-1} aria-labelledby="titulo-lembretes"
      className="scroll-mt-6 target:ring-2 target:ring-brand-text">
      <CardHeader>
        <CardTitle id="titulo-lembretes">Confirmações e lembretes</CardTitle>
        <CardDescription>Escolha os canais para as reservas feitas pela IA ou por link. Ao criar uma reunião manualmente, marque a confirmação automática para usar estes canais.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className={hours.noticeGrid}>
          <section className={panel}>
            <h4 className={heading}><MessageSquare size={17} aria-hidden />Conversa com o cliente</h4>
            {toggle("chat", "Confirmar na conversa")}
            {toggle("buttons", "Usar botões no WhatsApp com Uazapi", !current.chat && !current.reminderChat)}
            <p className={hint}>No WhatsApp compatível, o cliente pode entrar na reunião pelo botão. Em outros canais, recebe o link no texto.</p>
          </section>
          <section className={panel}>
            <h4 className={heading}><Mail size={17} aria-hidden />Convite por e-mail</h4>
            {toggle("email", "Enviar ao e-mail cadastrado")}
            {toggle("ics", "Anexar convite de calendário (.ics)", !current.email)}
            {toggle("askEmail", "Pedir o e-mail na conversa se faltar", !current.email || !current.chat)}
            <p className={hint}>
              {options.smtpEnabled ? "SMTP ativo." : "O envio por e-mail depende da ativação do SMTP."}{" "}
              {options.canConfigureSmtp &&
                <Link className={link} href="/settings/smtp" target="_blank" rel="noopener">Configurar e-mail&nbsp;↗</Link>}
            </p>
          </section>
          <section className={panel}>
            <h4 className={heading}><Bell size={17} aria-hidden />Lembretes para clientes</h4>
            {toggle("reminderChat", "Lembrar na conversa")}
            {toggle("reminderEmail", "Lembrar por e-mail")}
            <fieldset className="min-w-0 space-y-2">
              <legend className={hint}>Quanto tempo antes da reunião?</legend>
              <div className="flex flex-wrap gap-2">
                {choices.map(n => {
                  const active = minutes.includes(n);
                  return <button key={n} type="button" aria-pressed={active}
                    disabled={!active && minutes.length >= 5}
                    onClick={() => onMinutes(active ? minutes.filter(v => v !== n) : [...minutes, n])}
                    className={cn("inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold disabled:opacity-50",
                      active ? "border-brand bg-brand-soft text-brand-text" : "border-border-strong hover:bg-subtle")}>
                    {active && <Check size={14} aria-hidden />}{leadTimes.get(n) ?? n + " min"}
                  </button>;
                })}
              </div>
              {!minutes.length && <p className={hint}>Sem intervalo selecionado, nenhum lembrete será enviado.</p>}
              {!!minutes.length && !current.reminderChat && !current.reminderEmail &&
                <p className={hint}>Para enviar lembretes, ative pelo menos um canal acima.</p>}
            </fieldset>
          </section>
          <section className={panel}>
            <h4 className={heading}><Workflow size={17} aria-hidden />Acompanhamento</h4>
            {toggle("changes", "Avisar sobre reagendamentos e cancelamentos")}
            {toggle("notifyTeam", "Notificar o responsável no CRM")}
            <p className={hint}>Para receber avisos neste dispositivo, ative “Reuniões e lembretes” em{" "}
              <Link href="/perfil" target="_blank" rel="noopener" className={link}>Meu perfil → Notificações&nbsp;↗</Link>
            </p>
          </section>
        </div>
        <div className="space-y-2">
          <Label htmlFor="notice-message">Mensagem adicional na confirmação (opcional)</Label>
          <Input id="notice-message" maxLength={NOTICE_MESSAGE_MAX} aria-describedby="notice-hint"
            value={notices.message ?? ""} onChange={e => onChange({ message: e.target.value })}
            placeholder="Ex.: Separe suas dúvidas para aproveitarmos a conversa." />
          <p id="notice-hint" className={hint}>Uma linha, sem links. A agenda adiciona data, hora e o link disponível. {notices.message?.length ?? 0}/{NOTICE_MESSAGE_MAX}</p>
        </div>
        {stages && later && (
          <section className="space-y-3 border-t border-border pt-4">
            <h4 className="text-sm font-semibold">Avanço no funil de vendas</h4>
            <p className={hint}>A negociação só avança para etapas abertas do mesmo funil. Se escolher uma etapa aqui, o avanço ao agendar depende da regra do agente.</p>
            <div className={hours.noticeGrid}>
              <div className="min-w-0 space-y-2">
                <Label htmlFor="notice-confirmed">Ao confirmar presença</Label>
                <select className={formFieldClass} id="notice-confirmed" value={current.confirmedStage}
                  onChange={e => {
                    const next = stages.find(s => s.id === e.target.value);
                    const attended = stages.find(s => s.id === current.attendedStage);
                    onChange({ confirmedStage: e.target.value,
                      attendedStage: attended && isLaterStage(attended, next) ? attended.id : "" });
                  }}>
                  <option value="">Não mover</option>
                  {current.confirmedStage && !confirmed && <option disabled value={current.confirmedStage}>Etapa indisponível</option>}
                  {stages.map(s => <option key={s.id} value={s.id}>{s.funnelName} · {s.name}</option>)}
                </select>
              </div>
              <div className="min-w-0 space-y-2">
                <Label htmlFor="notice-attended">Ao registrar comparecimento</Label>
                <select className={formFieldClass} id="notice-attended" value={current.attendedStage}
                  onChange={e => onChange({ confirmedStage: current.confirmedStage, attendedStage: e.target.value })}>
                  <option value="">Não mover</option>
                  {current.attendedStage && !later.some(s => s.id === current.attendedStage) &&
                    <option disabled value={current.attendedStage}>Etapa indisponível</option>}
                  {later.map(s => <option key={s.id} value={s.id}>{s.funnelName} · {s.name}</option>)}
                </select>
              </div>
            </div>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
