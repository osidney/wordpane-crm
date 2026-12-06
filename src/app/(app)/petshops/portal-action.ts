"use server";

import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { PortalFormState } from "@/app/portal/actions";
import { portalOrganization, portalPermissions, portalSession } from "@/server/customer-portal/access";
import { getSettings } from "@/server/agenda/settings";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import { petshopInput, PetshopError } from "@/server/petshop/model";
import { bookPetshopFromPortal, petshopEnabled } from "@/server/petshop/service";

export async function reservePetshopPortal(_: PortalFormState, data: FormData): Promise<PortalFormState> {
  const org = await portalOrganization();
  const member = org ? await portalSession(org) : null;
  if (!org || !member || !portalPermissions(member.role).support || !await petshopEnabled(org)) notFound();
  const parsed = petshopInput.safeParse({ ...Object.fromEntries(data), op: "book", lead: "" });
  if (!parsed.success || parsed.data.op !== "book") return { error: "Confira os dados da reserva." };
  const { timezone } = await getSettings(org);
  const limit = addDaysISO(dayIsoInTz(new Date(), timezone), 120);
  if (parsed.data.endDay && parsed.data.endDay > limit) return { error: "Escolha uma saída dentro dos próximos 120 dias." };
  try {
    await bookPetshopFromPortal(org, member.contactId, parsed.data, timezone);
  } catch (error) {
    if (error instanceof PetshopError) return { error: error.message };
    throw error;
  }
  for (const path of ["/portal", "/petshops", "/agenda", "/meu-dia"]) revalidatePath(path);
  return { notice: "Reserva confirmada. Acompanhe o atendimento em Pet shop." };
}
