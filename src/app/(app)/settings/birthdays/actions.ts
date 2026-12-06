"use server";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getSessionOrNull } from "@/lib/auth/session";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { birthdaySettings,verifyBirthdayMessage } from "@/server/birthdays/service";
import { CampaignError } from "@/server/campaigns/service";
import type { ActionFeedback } from "@/components/automation/action-form";

export async function saveBirthdays(_:ActionFeedback, form:FormData):Promise<ActionFeedback> {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role) || !canUseModule(s,"settings",true) || needsConversationFilter(s)) notFound();
  const parsed = birthdaySettings.safeParse({...Object.fromEntries(form),
    variables: String(form.get("variables") ?? "").split("\n").map(t=>t.trim()).filter(Boolean)});
  if (!parsed.success) return { error:"Confira os dados da automação." };
  const cfg = parsed.data, org = s.organizationId, db = getSql();
  if (cfg.audience === "unit") {
    const [unit] = await db`select 1 from gym_unit where organization_id=${org} and id::text=${cfg.unit} and active`;
    if (!unit) return {error:"Selecione uma unidade ativa."};
  }
  if (cfg.mode === "task") {
    const [member] = await db`select 1 from member m join settings_module sm on sm.organization_id=m.organization_id and sm.module='tasks'
      where m.organization_id=${org} and m.id=${cfg.assignee} and not m.team_invitation_pending`;
    if (!member) return {error:"Ative Tarefas e escolha um responsável da equipe."};
  }
  if (cfg.mode === "send") {
    if (!canUseModule(s,"campaigns",true) || !cfg.sender || (cfg.sender!=="meta" && !cfg.body))
      return {error:"Escolha a conexão e preencha a mensagem."};
    try { await verifyBirthdayMessage(org,cfg); }
    catch (error) { return {error:error instanceof CampaignError ? error.message : "Não foi possível verificar a conexão."}; }
  }
  await db`insert into birthday_settings(organization_id,spec) values(${org},${JSON.stringify(cfg)}::jsonb)
    on conflict(organization_id) do update set spec=excluded.spec`;
  revalidatePath("/settings/birthdays");
  revalidatePath("/meu-dia");
  return {notice:"Configurações salvas."};
}
