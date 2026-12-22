"use server";
import {
  portalOrganization,
  portalSession,
  portalPermissions,
} from "@/server/customer-portal/access";
import { openRequest, type PortalFormState } from "./actions";
import { z } from "zod";
export async function openBudget(
  state: PortalFormState,
  form: FormData,
): Promise<PortalFormState> {
  const org = await portalOrganization();
  const member = org && (await portalSession(org));
  if (!member || !portalPermissions(member.role).manage)
    return { error: "Apenas gestores podem pedir orçamentos." };
  const title = z.string().trim().min(3).max(120).safeParse(form.get("title"));
  if (!title.success) return { error: "Informe o serviço ou projeto." };
  form.set("title", "Orçamento · " + title.data);
  return openRequest(state, form);
}
