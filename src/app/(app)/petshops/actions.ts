"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { ActionFeedback } from "@/components/automation/action-form";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSettings } from "@/server/agenda/settings";
import { PetshopError, petshopInput } from "@/server/petshop/model";
import { mutatePetshop, petshopEnabled } from "@/server/petshop/service";

export async function savePetshop(_: ActionFeedback, data: FormData): Promise<ActionFeedback> {
  const actor = await getSessionOrNull();
  if (!actor || !canUseModule(actor, "petshop", true) || needsConversationFilter(actor) || !await petshopEnabled(actor.organizationId)) notFound();
  const parsed = petshopInput.safeParse(Object.fromEntries(data));
  if (!parsed.success) return { error: "Confira os campos preenchidos." };
  const form = parsed.data;
  if ((form.op === "pet" || form.op === "editPet") && !canUseModule(actor,"contacts")) notFound();
  if ((form.op === "book" || form.op === "package") && form.lead && !canUseModule(actor, "pipeline")) notFound();
  if ((form.op === "followup" || form.op === "birthday") && (!canUseModule(actor, "tasks", true) || !canUseModule(actor,"contacts"))) notFound();
  try {
    const { timezone } = await getSettings(actor.organizationId);
    await mutatePetshop(actor, form, timezone);
  } catch (error) {
    if (error instanceof PetshopError) return { error: error.message };
    if ((error as { code?: string })?.code === "23505") return { error: "Já existe um cadastro com esse nome." };
    throw error;
  }
  for (const path of ["/petshops", "/agenda", "/meu-dia", "/portal", "/tarefas"]) revalidatePath(path);
  return { notice: form.op === "birthday" || form.op === "followup" ? "Lembrete disponível em Tarefas." : "Alteração registrada." };
}
