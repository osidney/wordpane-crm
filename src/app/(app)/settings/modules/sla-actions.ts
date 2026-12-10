"use server";

import { revalidatePath } from "next/cache";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { CHANNEL_ORDER } from "@/lib/channels";
import { slaSettingsSchema } from "@/lib/sla";
import { saveSlaSettings, slaGroups, slaSchedule } from "@/server/sla/settings";

export async function updateSla(_: { ok: boolean; message: string }, form: FormData) {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !canUseModule(session, "settings", true) || needsConversationFilter(session)) {
    return { ok: false, message: "Seu perfil não pode alterar o SLA." };
  }
  const org = session.organizationId;
  const [groups, schedule] = await Promise.all([slaGroups(org), slaSchedule(org)]);
  const entries = (names: readonly string[], prefix: string) => Object.fromEntries(names.flatMap(name => {
    const raw = String(form.get(prefix + name) ?? "").trim();
    return raw ? [[name, Number(raw)]] : [];
  }));
  const parsed = slaSettingsSchema.safeParse({
    target: Number(form.get("target")),
    warning: Number(form.get("warning")),
    businessHours: form.has("businessHours"),
    notifyManagers: form.has("notifyManagers"),
    holidays: [...new Set(String(form.get("holidays") ?? "").split(/[\s,;]+/).filter(Boolean))].sort(),
    channels: entries(CHANNEL_ORDER, "channel-"),
    teams: entries(groups.map(group => group.id), "team-"),
  });
  if (!parsed.success) return { ok: false, message: "Confira os prazos em minutos e as datas no formato AAAA-MM-DD." };
  if (parsed.data.businessHours && !Object.values(schedule.week).some(intervals => intervals.length)) {
    return { ok: false, message: "Cadastre um horário de atendimento na Agenda para contar minutos úteis." };
  }
  if (!await saveSlaSettings(org, parsed.data)) return { ok: false, message: "Ative o módulo para salvar as metas." };
  revalidatePath("/", "layout");
  return { ok: true, message: "Metas de SLA salvas." };
}
