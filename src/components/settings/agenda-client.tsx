"use client";

import hours from "./hours.module.css";
import { MeetingNoticesCard } from "./meeting-notices";
import type { MeetingNotices, MeetingNoticeOptions } from "@/lib/meeting-notices";
import {Plus,X} from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  CONNECTOR_META,
  CONNECTOR_ORDER,
  type ConnectorId,
  type GoogleVisibility,
} from "@/lib/agenda-connectors";
import { ConnectorCredentials } from "@/components/settings/connector-credentials";

/**
 * 015 — Ajustes → Agenda: cuándo atiende el negocio y cómo se entrega la
 * reunión.
 */

type Interval = { start: string; end: string };
type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
type WeeklyHours = Partial<Record<DayKey, Interval[]>>;

type Settings = {
  meetingNotices?: Partial<MeetingNotices>;
  googleVisibility: GoogleVisibility;
  reminderMinutes?: number[];
  weeklyHours: WeeklyHours;
  slotMinutes: number;
  bufferMinutes: number;
  minNoticeHours: number;
  maxDaysAhead: number;
  timezone: string;
  connector: ConnectorId;
  meetingLink: string | null;
};

const DAYS: { key: DayKey; label: string }[] = [
  { key: "mon", label: "Segunda-feira" },
  { key: "tue", label: "Terça-feira" },
  { key: "wed", label: "Quarta-feira" },
  { key: "thu", label: "Quinta-feira" },
  { key: "fri", label: "Sexta-feira" },
  { key: "sat", label: "Sábado" },
  { key: "sun", label: "Domingo" },
];

const DEFAULT_INTERVAL: Interval = { start: "09:00", end: "18:00" };

export function AgendaClient() {
  const [noticeOptions, setNoticeOptions] = useState<MeetingNoticeOptions | null>(null);
  const [noticeChanges, setNoticeChanges] = useState<Partial<MeetingNotices>>();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [savedVisibility, setSavedVisibility] = useState<GoogleVisibility>("busy");
  const [slots, setSlots] = useState<{ label: string }[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void (async () => {
      const [cfg, avail] = await Promise.all([
        fetch("/api/calendar/settings?include=notices").catch(() => null),
        fetch("/api/calendar/availability").catch(() => null),
      ]);
      if (cfg?.ok) {
        const data = (await cfg.json()) as { settings: Settings; noticeOptions?: MeetingNoticeOptions };
        setNoticeOptions(data.noticeOptions ?? null);
        setSettings(data.settings);
        setSavedVisibility(data.settings.googleVisibility);
      } else setError("Não foi possível carregar as configurações da Agenda. Atualize a página para tentar novamente.");
      if (avail?.ok) {
        const data = (await avail.json()) as { slots: { label: string }[] };
        setSlots(data.slots.slice(0, 5));
      } else {
        setSlots([]);
      }
    })();
  }, []);

  const loaded = settings !== null;
  useEffect(() => {
    if (!loaded || window.location.hash !== "#lembretes") return;
    // The anchor is rendered only after the calendar settings have loaded.
    const reminders = document.getElementById("lembretes");
    reminders?.scrollIntoView({ block: "center" });
    reminders?.focus({ preventScroll: true });
  }, [loaded]);

  async function refreshPreview() {
    const res = await fetch("/api/calendar/availability").catch(() => null);
    if (!res?.ok) return setSlots([]);
    const data = (await res.json()) as { slots: { label: string }[] };
    setSlots(data.slots.slice(0, 5));
  }

  function patch(next: Partial<Settings>) {
    setSettings((s) => (s ? { ...s, ...next } : s));
    setSaved(false);
  }

  function toggleDay(day: DayKey) {
    if (!settings) return;
    const current = settings.weeklyHours[day];
    const weeklyHours = { ...settings.weeklyHours };
    if (current && current.length > 0) delete weeklyHours[day];
    else weeklyHours[day] = [{ ...DEFAULT_INTERVAL }];
    patch({ weeklyHours });
  }

  function setIntervalAt(day: DayKey, index: number, next: Partial<Interval>) {
    if (!settings) return;
    const intervals = [...(settings.weeklyHours[day] ?? [])];
    const current = intervals[index];
    if (!current) return;
    intervals[index] = { ...current, ...next };
    patch({ weeklyHours: { ...settings.weeklyHours, [day]: intervals } });
  }

  function addInterval(day: DayKey) {
    if (!settings) return;
    const intervals = [...(settings.weeklyHours[day] ?? [])];
    intervals.push({ start: "16:00", end: "18:00" });
    patch({ weeklyHours: { ...settings.weeklyHours, [day]: intervals } });
  }

  function removeInterval(day: DayKey, index: number) {
    if (!settings) return;
    const intervals = (settings.weeklyHours[day] ?? []).filter(
      (_, i) => i !== index
    );
    const weeklyHours = { ...settings.weeklyHours };
    if (intervals.length === 0) delete weeklyHours[day];
    else weeklyHours[day] = intervals;
    patch({ weeklyHours });
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSaved(false);
    const res = await fetch("/api/calendar/settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        meetingNotices: noticeChanges,
        reminderMinutes: settings.reminderMinutes ?? [],
        weeklyHours: settings.weeklyHours,
        slotMinutes: settings.slotMinutes,
        bufferMinutes: settings.bufferMinutes,
        minNoticeHours: settings.minNoticeHours,
        maxDaysAhead: settings.maxDaysAhead,
        timezone: settings.timezone.trim(),
        connector: settings.connector,
        ...(settings.connector === "google" && { googleVisibility: settings.googleVisibility }),
        meetingLink: settings.meetingLink?.trim()
          ? settings.meetingLink.trim()
          : null,
      }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(data?.error?.message ?? "Não foi possível salvar");
      return;
    }
    const data = (await res.json()) as { settings: Settings };
    setSettings(data.settings);
    setNoticeChanges(undefined);
    setSavedVisibility(data.settings.googleVisibility);
    setSaved(true);
    void refreshPreview();
  }

  if (!settings) return error ? <p role="alert" className="text-sm text-danger-text">{error}</p>
    : <p className="text-sm text-text-3">Carregando…</p>;

  return (
    <div className={hours.layout}>
      <Card>
        <CardHeader>
          <CardTitle>Horário de atendimento</CardTitle>
          <CardDescription>
            Defina os períodos disponíveis para agendamento no fuso horário da empresa. Os dias sem horários ficarão fechados.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {DAYS.map((day) => {
            const intervals = settings.weeklyHours[day.key] ?? [];
            const open = intervals.length > 0;
            return (
              <div key={day.key} className={hours.day}>
                <button
                  type="button"
                  aria-pressed={open} onClick={() => toggleDay(day.key)}
                  className={cn(
                    "rounded-lg px-2 text-left text-sm font-semibold transition-colors",
                    open
                      ? "bg-brand-tint text-brand-text"
                      : "text-text-3 hover:bg-accent"
                  )}
                >
                  {day.label}
                </button>
                <div className={hours.slots}>
                  {!open && <span className={hours.closed}>Fechado</span>}
                  {intervals.map((iv, i) => (
                    <div key={i} className={hours.range}>
                      <Input
                        type="time"
                        aria-label={day.label+" · Início "+(i+1)} value={iv.start}
                        onChange={(e) =>
                          setIntervalAt(day.key, i, { start: e.target.value })
                        }
                        className="min-w-0"
                      />
                      <span className="text-text-3">a</span>
                      <Input
                        type="time"
                        aria-label={day.label+" · Fim "+(i+1)} value={iv.end}
                        onChange={(e) =>
                          setIntervalAt(day.key, i, { end: e.target.value })
                        }
                        className="min-w-0"
                      />
                      <button
                        type="button"
                        onClick={() => removeInterval(day.key, i)}
                        className="text-sm text-text-3 hover:text-foreground"
                        aria-label={"Remover intervalo "+(i+1)+" de "+day.label}
                      >
                        <X size={15}/>
                      </button>
                    </div>
                  ))}
                </div>
                  {open && (
                    <button
                      type="button"
                      onClick={() => addInterval(day.key)}
                      className={hours.add} aria-label={"Adicionar intervalo em "+day.label}
                    >
                      <Plus size={15}/> Intervalo
                    </button>
                  )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regras de disponibilidade</CardTitle>
        </CardHeader>
        <CardContent className={hours.rules}>
          <div className="space-y-1.5">
            <Label htmlFor="slot">Duração do agendamento (min)</Label>
            <Input
              id="slot"
              type="number"
              min={10}
              max={240}
              value={settings.slotMinutes}
              onChange={(e) => patch({ slotMinutes: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="buffer">Intervalo entre agendamentos (min)</Label>
            <Input
              id="buffer"
              type="number"
              min={0}
              max={120}
              value={settings.bufferMinutes}
              onChange={(e) => patch({ bufferMinutes: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notice">Antecedência mínima (horas)</Label>
            <Input
              id="notice"
              type="number"
              min={0}
              max={72}
              value={settings.minNoticeHours}
              onChange={(e) => patch({ minNoticeHours: Number(e.target.value) })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ahead">Disponibilidade futura (dias)</Label>
            <Input
              id="ahead"
              type="number"
              min={1}
              max={60}
              value={settings.maxDaysAhead}
              onChange={(e) => patch({ maxDaysAhead: Number(e.target.value) })}
            />
          </div>
          <div className="col-span-full space-y-1.5">
            <Label htmlFor="tz">Fuso horário</Label>
            <Input
              id="tz"
              value={settings.timezone}
              onChange={(e) => patch({ timezone: e.target.value })}
              placeholder="America/Sao_Paulo"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Link da reunião</CardTitle>
          <CardDescription>
            Use uma sala fixa ou conecte sua conta ao provedor de reuniões. Se o provedor falhar, o agendamento será mantido e você poderá gerar o link novamente.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {CONNECTOR_ORDER.map((id) => {
            const meta = CONNECTOR_META[id];
            const active = settings.connector === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => patch({ connector: id })}
                className={cn(
                  "block w-full rounded-sm border px-3 py-2.5 text-left transition-colors",
                  active
                    ? "border-brand bg-brand-tint"
                    : "border-border hover:bg-accent"
                )}
              >
                <span
                  className={cn(
                    "block text-sm font-semibold",
                    active && "text-brand-text"
                  )}
                >
                  {meta.label}
                  {!meta.external && (
                    <span className="ml-2 text-[11px] font-normal text-text-3">
                      sem integrações externas
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block text-xs text-text-2">
                  {meta.description}
                </span>
              </button>
            );
          })}
        </CardContent>
      </Card>

      {settings.connector === "google" && (
        <Card>
          <CardHeader>
            <CardTitle>Eventos do Google Agenda</CardTitle>
            <CardDescription>
              Escolha o que a equipe vê na Agenda e no Meu Dia. Os horários ocupados
              continuam bloqueados para agendamento, mesmo com os eventos ocultos.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Label htmlFor="google-visibility">Visibilidade dos eventos externos</Label>
            <select
              id="google-visibility"
              className="block w-full rounded-lg border border-border bg-transparent px-3 py-2 text-sm"
              value={settings.googleVisibility}
              onChange={e => patch({ googleVisibility: e.target.value as GoogleVisibility })}
            >
              <option value="busy">Somente horários e disponibilidade</option>
              <option value="public">Incluir títulos de eventos públicos</option>
              <option value="hidden">Ocultar eventos do Google</option>
            </select>
            <p className="text-xs text-text-2">
              Apenas eventos marcados como públicos no Google podem exibir o título.
              Perfis com acesso restrito veem somente horários e disponibilidade.
              Descrições, convidados e links ficam no Google.
            </p>
          </CardContent>
        </Card>
      )}

      {settings.connector === "enlace-fijo" && (
        <Card>
          <CardHeader>
            <CardTitle>Link fixo da sua sala</CardTitle>
            <CardDescription>
              O link é compartilhado na confirmação do agendamento. Deixe em branco para agendar sem enviar um link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Input
              value={settings.meetingLink ?? ""}
              onChange={(e) => patch({ meetingLink: e.target.value })}
              placeholder="https://…  (opcional)"
            />
          </CardContent>
        </Card>
      )}

      {noticeOptions && settings.meetingNotices && (
        <MeetingNoticesCard notices={settings.meetingNotices} options={noticeOptions}
          minutes={settings.reminderMinutes ?? []}
          onChange={next => {
            setNoticeChanges(current => ({ ...current, ...next }));
            patch({ meetingNotices: { ...settings.meetingNotices, ...next } });
          }}
          onMinutes={reminderMinutes => patch({ reminderMinutes })} />
      )}

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>
          {saving ? "Salvando…" : "Salvar"}
        </Button>
        {saved && <span role="status" className="text-sm text-brand-text">Salvo</span>}
        {error && <span role="alert" className="text-sm text-danger-text">{error}</span>}
      </div>

      {/* Las credenciales se guardan por su cuenta, no con el botón de arriba:
          se validan contra el proveedor antes de tocar la base. */}
      {settings.connector !== "enlace-fijo" && (
        <ConnectorCredentials connector={settings.connector}
          pendingVisibility={settings.connector === "google" && settings.googleVisibility !== savedVisibility} />
      )}

      <Card>
        <CardHeader>
          <CardTitle>Próximos horários disponíveis</CardTitle>
          <CardDescription>
            Horários que um cliente pode agendar agora.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {slots === null && <p className="text-sm text-text-3">Calculando…</p>}
          {slots?.length === 0 && (
            <p className="text-sm text-text-3">
              Nenhum horário disponível. Confira o expediente, a antecedência mínima e os agendamentos existentes.
            </p>
          )}
          {slots && slots.length > 0 && (
            <ul className="space-y-1 text-sm">
              {slots.map((s, i) => (
                <li key={i}>{s.label}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
