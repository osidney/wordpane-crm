"use server";

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import type { ActionFeedback } from "@/components/automation/action-form";
import { canUseModule } from "@/lib/auth/crm-access";
import { BarberError, createBarberFollowup, saveBarberCommission, saveBarberProfile } from "@/server/barber/service";
import { requireVertical } from "@/server/verticals/access";

export async function manageBarber(operation: "profile" | "commission" | "followup", _: ActionFeedback, form: FormData): Promise<ActionFeedback> {
  const actor = await requireVertical("barber", true);
  const data = Object.fromEntries(form);
  try {
    let notice: string;
    if (operation === "commission") {
      if (!canUseModule(actor, "finance", true)) return { error: "Você não pode configurar comissões." };
      await saveBarberCommission(actor.organizationId, data);
      notice = "Percentual atualizado para os próximos atendimentos concluídos.";
    } else {
      if (!canUseModule(actor, "contacts", operation === "profile")) return { error: "Você não pode alterar o acompanhamento deste contato." };
      if (operation === "followup") {
        if (!canUseModule(actor, "tasks", true)) return { error: "Você não pode criar tarefas." };
        const result = await createBarberFollowup(actor, String(data.contact ?? ""));
        notice = result.already ? "Já existe uma tarefa para este retorno." : "Tarefa de retorno criada.";
        revalidatePath("/tarefas");
        revalidatePath("/meu-dia");
        revalidatePath("/agenda");
      } else {
        await saveBarberProfile(actor.organizationId, data);
        notice = "Preferências salvas.";
      }
    }
    revalidatePath("/barbearias");
    return { notice };
  } catch (error) {
    if (error instanceof BarberError) return { error: error.message };
    if (error instanceof ZodError) return { error: "Confira os campos preenchidos." };
    throw error;
  }
}
