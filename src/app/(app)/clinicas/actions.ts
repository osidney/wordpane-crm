"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionFeedback } from "@/components/automation/action-form";
import { canUseModule } from "@/lib/auth/crm-access";
import { dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import {
  addClinicWaitlist, ClinicError, clinicPatients, closeClinicWaitlist, patientInput,
  placeClinicWaitlist, saveClinicPatient, waitlistInput,
} from "@/server/clinic/service";
import { tasksEnabled } from "@/server/tasks/access";
import { TaskError } from "@/server/tasks/model";
import { createTask } from "@/server/tasks/service";
import { requireVertical } from "@/server/verticals/access";

const waitlistUpdate = z.object({ id: z.uuid(), appointment: z.uuid() });

export async function manageReception(operation: "patient" | "wait" | "place" | "close" | "return",
  _state: ActionFeedback, form: FormData): Promise<ActionFeedback> {
  const actor = await requireVertical("clinic", true);
  if (!canUseModule(actor, "contacts")) return { error: "Você precisa de acesso aos contatos." };
  const org = actor.organizationId;
  const field = (name: string) => String(form.get(name) ?? "").trim();
  let notice: string;
  try {
    switch (operation) {
      case "patient": {
        await saveClinicPatient(org, patientInput.parse({
          contact: field("contact"), guardian: field("guardian"), payment: field("payment"),
          unit: field("unit"), returnOn: field("returnOn"),
        }));
        notice = "Cadastro administrativo salvo.";
        break;
      }
      case "wait": {
        const input = waitlistInput.parse({
          contact: field("contact"), service: field("service"), professional: field("professional"),
          fromOn: field("fromOn"), throughOn: field("throughOn"),
        });
        const { timezone } = await getSettings(org);
        if (input.fromOn < dayIsoInTz(new Date(), timezone)) return { error: "Escolha a data de hoje ou uma data futura." };
        await addClinicWaitlist(org, input);
        notice = "Paciente incluído na lista de espera.";
        break;
      }
      case "place": {
        const { id, appointment } = waitlistUpdate.parse({ id: field("id"), appointment: field("appointment") });
        const { timezone } = await getSettings(org);
        await placeClinicWaitlist(org, id, appointment, timezone);
        notice = "Encaixe vinculado à consulta.";
        break;
      }
      case "close": {
        await closeClinicWaitlist(org, z.uuid().parse(field("id")));
        notice = "Solicitação removida da lista de espera.";
        break;
      }
      case "return": {
        if (!canUseModule(actor, "tasks", true) || !await tasksEnabled(org)) {
          return { error: "Você precisa de acesso para criar tarefas." };
        }
        const contact = z.string().min(1).max(128).parse(field("contact"));
        const [patient] = await clinicPatients(org, "", contact);
        const { timezone } = await getSettings(org);
        const now = new Date();
        if (!patient?.returnOn || patient.returnOn < dayIsoInTz(now, timezone)) {
          return { error: "Salve uma data de retorno válida na ficha do paciente." };
        }
        const due = zonedWallClockToUtc(patient.returnOn, "09:00", timezone);
        if (!due || due <= now) return { error: "O horário do lembrete já passou. Escolha uma data futura." };
        const key = createHash("sha256").update(JSON.stringify(["clinic-return", contact, due.toISOString()])).digest("hex");
        const requestId = `${key.slice(0,8)}-${key.slice(8,12)}-4${key.slice(13,16)}-8${key.slice(17,20)}-${key.slice(20,32)}`;
        const task = await createTask(actor, {
          title: "Acompanhar retorno do paciente", dueAt: due.toISOString(), reminderMinutes: 15,
          links: [{ kind: "contact", id: contact }], requestId,
        });
        if (!task) throw new ClinicError("Não foi possível criar a tarefa de retorno.");
        revalidatePath("/tarefas");
        revalidatePath("/agenda");
        revalidatePath("/meu-dia");
        notice = "Tarefa de retorno disponível em Minhas tarefas, com lembrete.";
      }
    }
    revalidatePath("/clinicas");
    return { notice };
  } catch (error) {
    if (error instanceof ClinicError || error instanceof TaskError) return { error: error.message };
    if (error instanceof z.ZodError) return { error: "Confira os campos antes de continuar." };
    console.error("clinic.reception", { operation, name: error instanceof Error ? error.name : "unknown" });
    return { error: "Não foi possível salvar. Tente novamente." };
  }
}
