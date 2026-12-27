"use client";

import Link from "next/link";
import { useActionState } from "react";
import { BusinessSection } from "@/components/ui/business-workspace";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { CHANNEL_LABEL, CHANNEL_ORDER } from "@/lib/channels";
import type { SlaSettings } from "@/lib/sla";
import { updateSla } from "@/app/(app)/settings/modules/sla-actions";

export function SlaSettingsForm({ config, groups, timezone, telegram }: {
  telegram?: boolean;
  config: SlaSettings;
  groups: { id: string; name: string }[];
  timezone: string;
}) {
  const [state, submit, pending] = useActionState(updateSla, { ok: false, message: "" });
  const field = "grid min-w-0 gap-1.5 text-sm font-medium";
  return (
    <form action={submit} className="space-y-4">
      <BusinessSection title="Meta e alertas">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={field}>Prazo padrão (min)
            <Input required name="target" type="number" min={1} max={1440} defaultValue={config.target} />
          </label>
          <label className={field}>Avisar visualmente antes do vencimento (min)
            <Input required name="warning" type="number" min={0} max={1440} defaultValue={config.warning} />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input className="mt-1 accent-primary" type="checkbox" name="notifyManagers" defaultChecked={config.notifyManagers} />
            Avisar também os administradores quando o SLA vencer
          </label>
        </div>
      </BusinessSection>
      <BusinessSection title="Horário de atendimento">
        <div className="space-y-4">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input className="accent-primary" type="checkbox" name="businessHours" defaultChecked={config.businessHours} />
            Contar apenas minutos dentro do horário da Agenda
          </label>
          <p className="text-sm text-text-2">Fuso da Agenda · {timezone}. <Link href="/settings/modules/calendar" className="font-semibold text-brand-text underline">Revisar horários</Link></p>
          <label className={field}>Feriados e dias sem expediente
            <textarea name="holidays" rows={3} defaultValue={config.holidays.join("\n")}
              className="w-full rounded-xl border bg-background px-3 py-2 font-normal" aria-describedby="sla-holidays-hint" />
            <span id="sla-holidays-hint" className="text-xs font-normal text-text-2">Informe uma data por linha no formato AAAA-MM-DD. Vale quando a contagem usa o horário da Agenda.</span>
          </label>
        </div>
      </BusinessSection>
      <BusinessSection title="Prazo por canal e equipe">
        <div className="space-y-4">
          <p className="text-sm text-text-2">Campos vazios usam a meta padrão. A meta da equipe do responsável tem prioridade sobre a meta do canal. Se houver mais de uma equipe, vale o menor prazo configurado.</p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {CHANNEL_ORDER.filter(channel => channel !== "telegram" || telegram || config.channels.telegram).map(channel => <label key={channel} className={field}>{CHANNEL_LABEL[channel]} (min)
              <Input name={"channel-" + channel} type="number" min={1} max={1440} defaultValue={config.channels[channel]} placeholder="Usar padrão" />
            </label>)}
          </div>
          {groups.length > 0 && <div className="grid gap-3 border-t pt-4 sm:grid-cols-2 xl:grid-cols-4">
            {groups.map(group => <label key={group.id} className={field}>{group.name} (min)
              <Input name={"team-" + group.id} type="number" min={1} max={1440} defaultValue={config.teams[group.id]} placeholder="Usar meta do canal" />
            </label>)}
          </div>}
        </div>
      </BusinessSection>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Salvando…" : "Salvar metas"}</Button>
        {state.message && <span role={state.ok ? "status" : "alert"} className={state.ok ? "text-brand-text" : "text-danger-text"}>{state.message}</span>}
      </div>
    </form>
  );
}
