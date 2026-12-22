"use server";
import { isVerticalId, type VerticalId } from "@/lib/verticals";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { canManageInstagramAutomations } from "@/server/instagram/automation-store";
import { followupBuilderHref } from "@/lib/followup";
import { mayManageRules } from "@/server/followup/service";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { availableModules, type ModuleId } from "@/server/modules/catalog";
export async function activateModule(id: ModuleId) {
  const s = await getSessionOrNull();
  if(id==="marketing" && s?.role!=="owner") notFound();
  if ((id==="commerce"||id==="fiscal")&&(!s||!canUseModule(s,"finance",true))) notFound();
  if (!s || !canConfigure(s.role) || !canUseModule(s, "settings", true) || needsConversationFilter(s) || !availableModules().includes(id))
    notFound();
  await getSql()`insert into settings_module(organization_id,module) values(${s.organizationId},${id}) on conflict do nothing`;
  revalidatePath("/", "layout");
  revalidatePath("/settings/modules");
  if (id === "instagram_automations" && canManageInstagramAutomations(s)) redirect(instagramWorkspaceHref);
  redirect(id==="followup" && canUseModule(s,"inbox") && mayManageRules(s) ? followupBuilderHref : "/settings/modules/" + id);
}

export async function deactivateModule(id: "academy" | "marketing" | "commerce" | "fiscal" | "sla" | "instagram_automations" | "zernio" | "followup" | "shop_orders" | "feedback" | "tasks" | "proposals" | "mailbox" | "customer_portal" | "gym" | VerticalId) {
  if (id !== "academy" && id !== "marketing" && id !== "commerce" && id !== "fiscal" && id !== "sla" && id !== "instagram_automations" && id !== "zernio" && id !== "followup" && id !== "shop_orders" && id !== "feedback" && id !== "tasks" && id !== "proposals" && id !== "mailbox" && id !== "customer_portal" && id !== "gym" && !isVerticalId(id)) notFound();
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !canUseModule(session, "settings", true) || needsConversationFilter(session)) notFound();
  if((id==="commerce"||id==="fiscal")&&!canUseModule(session,"finance",true)) notFound();
  await getSql().begin(async tx => {
    if(id==="marketing"){
      if(session.role!=="owner")notFound();
      const org=session.organizationId;
      await tx`delete from marketing_authorization where organization_id=${org}`;
      await tx`delete from marketing_access where organization_id=${org}`;
      await tx`update marketing_account set enabled=false where organization_id=${org}`;
      await tx`update marketing_report set share_digest=null,expires_at=null where organization_id=${org}`;
      await tx`delete from marketing_schedule where organization_id=${org}`;
    }
    if(id==="commerce") await tx`update commerce_rules set auto_from=null where organization_id=${session.organizationId}`;
    if(id==="fiscal") await tx`update fiscal_preferences set config=jsonb_set(config,'{automatic}','false'::jsonb) where organization_id=${session.organizationId}`;
    await tx`delete from settings_module where organization_id=${session.organizationId} and module=${id}`;
    if (id === "instagram_automations") {
      await tx`update instagram_automation set active_since=null where organization_id=${session.organizationId}`;
    }
    if (id === "followup") {
      await tx`update followup_run set state='paused',detail='Módulo desativado.',claimed_at=null
        where organization_id=${session.organizationId} and state in ('pending','processing','action','review')`;
      await tx`update followup_rule set active=false where organization_id=${session.organizationId}`;
    }
    if (id === "feedback") {
      await tx`update support_feedback set state='cancelled' where organization_id=${session.organizationId} and state='pending'`;
    }
    if (id === "customer_portal") {
      await tx`delete from customer_portal_session where organization_id=${session.organizationId}`;
      await tx`delete from customer_portal_code where organization_id=${session.organizationId}`;
    }
  });
  revalidatePath("/", "layout");
  redirect("/settings/modules/" + id);
}
