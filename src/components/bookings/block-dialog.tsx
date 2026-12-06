"use client";

import { useId, useState } from "react";
import { CalendarX } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { blockStartUtc } from "@/lib/time/calendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * 215 — Bloquear un horario: para compromisos que viven fuera del CRM. Ese
 * tiempo deja de ofrecerse. Se abre desde la barra o tocando un hueco vacío de
 * la rejilla, ya con ese día y esa hora.
 */

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600];

function durationLabel(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function BlockDialog({
  initialDay,
  initialTime,
  timezone,
  onCancel,
  onCreated,
}: {
  initialDay: string;
  initialTime: string;
  timezone: string;
  onCancel: () => void;
  onCreated: (day: string) => void;
}) {
  const formId = useId();
  const [day, setDay] = useState(initialDay);
  const [time, setTime] = useState(initialTime);
  const [minutes, setMinutes] = useState(60);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    // El día y la hora son del NEGOCIO, no del navegador (antes, `new Date()`
    // sobre un datetime-local bloqueaba la hora del reloj de quien miraba).
    const startUtc = blockStartUtc(day, time, timezone);
    if (!startUtc) {
      setError("O horário escolhido não existe no fuso da empresa");
      return;
    }
    setBusy(true);
    setError(null);
    const res = await fetch("/api/bookings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "block",
        startUtc,
        durationMinutes: minutes,
        notes: notes.trim() || null,
      }),
    }).catch(() => null);
    setBusy(false);
    if (res?.status !== 201) {
      const data = (await res?.json().catch(() => null)) as { error?: { message?: string } } | null;
      setError(data?.error?.message ?? "Não foi possível bloquear esse horário");
      return;
    }
    onCreated(day);
  }

  return (
    <CrmDialog
      title="Bloquear horário"
      description="O bloqueio retira o período dos horários disponíveis para agendamento."
      icon={CalendarX}
      onClose={onCancel}
      busy={busy}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onCancel}>Cancelar</Button>
          <Button type="submit" form={formId} disabled={busy || !day || !time}>
            {busy ? "Bloqueando…" : "Bloquear"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="bloqueo-dia">Dia</Label>
            <Input id="bloqueo-dia" type="date" required value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bloqueo-hora">Hora</Label>
            <Input
              id="bloqueo-hora"
              type="time"
              required
              step={300}
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bloqueo-duracion">Duração</Label>
          <select
            id="bloqueo-duracion"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-sm focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft"
          >
            {DURATIONS.map((d) => (
              <option key={d} value={d}>
                {durationLabel(d)}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bloqueo-nota">Motivo (opcional)</Label>
          <Input
            id="bloqueo-nota"
            value={notes}
            maxLength={120}
            placeholder="Almoço com fornecedor"
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>

        <p className="text-xs text-text-3">Fuso horário da empresa ({timezone}).</p>

        {error && (
          <p role="alert" className="text-sm text-danger-text">
            {error}
          </p>
        )}
      </form>
    </CrmDialog>
  );
}
