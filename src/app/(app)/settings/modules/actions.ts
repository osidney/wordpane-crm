"use server";
import { redirect, notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { availableModules, type ModuleId } from "@/server/modules/catalog";
export async function activateModule(id: ModuleId) {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role) || !canUseModule(s, "settings", true) || needsConversationFilter(s) || !availableModules().includes(id))
    notFound();
  await getSql()`insert into settings_module(organization_id,module) values(${s.organizationId},${id}) on conflict do nothing`;
  revalidatePath("/", "layout");
  revalidatePath("/settings/modules");
  redirect("/settings/modules/" + id);
}

export async function deactivateModule(id: "tasks" | "proposals" | "mailbox") {
  if (id !== "tasks" && id !== "proposals" && id !== "mailbox") notFound();
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role) || !canUseModule(session, "settings", true) || needsConversationFilter(session)) notFound();
  await getSql()`delete from settings_module where organization_id=${session.organizationId} and module=${id}`;
  revalidatePath("/", "layout");
  redirect("/settings/modules/" + id);
}
