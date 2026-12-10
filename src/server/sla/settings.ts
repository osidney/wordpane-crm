import { getSql } from "@/lib/db";
import { isValidTimeZone } from "@/lib/time/slots";
import { defaultSlaSettings, slaSettingsSchema } from "@/lib/sla";
import type { SlaSettings } from "@/lib/sla";
import { DEFAULT_TIMEZONE, getSettings } from "@/server/agenda/settings";

export async function slaFor(org: string) {
  const [row] = await getSql()<{ config: unknown }[]>`
    select s.config from settings_module m
    left join crm_sla_settings s using (organization_id)
    where m.organization_id=${org} and m.module='sla'`;
  return row ? slaSettingsSchema.safeParse(row.config).data ?? defaultSlaSettings : null;
}

export async function slaSchedule(org: string) {
  const agenda = await getSettings(org);
  return {
    timezone: isValidTimeZone(agenda.timezone) ? agenda.timezone : DEFAULT_TIMEZONE,
    week: agenda.weeklyHours,
  };
}

export async function slaGroups(org: string) {
  return getSql()<{ id: string; name: string }[]>`
    select id::text,name from crm_team_group where organization_id=${org} order by name,id`;
}

export async function saveSlaSettings(org: string, config: SlaSettings) {
  const [saved] = await getSql()`insert into crm_sla_settings(organization_id,config)
    select organization_id,${JSON.stringify(config)}::jsonb from settings_module
    where organization_id=${org} and module='sla'
    on conflict (organization_id) do update set config=excluded.config returning organization_id`;
  return Boolean(saved);
}
