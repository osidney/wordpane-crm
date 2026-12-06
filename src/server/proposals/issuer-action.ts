"use server";
import { revalidatePath } from "next/cache";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { issuerSchema } from "@/lib/proposal-issuer";
import { proposalsEnabled } from "./access";
import { saveIssuer } from "./issuer";

export async function updateIssuer(_previous: string, form: FormData) {
  const s = await getSessionOrNull();
  if (!s || !canConfigure(s.role) || !canUseModule(s, "settings", true) || needsConversationFilter(s) || !await proposalsEnabled(s.organizationId)) return "Você não tem acesso a esta configuração.";
  const result = issuerSchema.safeParse(Object.fromEntries(form));
  if (!result.success) return result.error.issues[0]?.message || "Confira os dados da empresa.";
  try {
    await saveIssuer(s.organizationId, result.data);
  } catch {
    return "Não foi possível salvar os dados da empresa. Tente novamente.";
  }
  revalidatePath("/settings/modules/proposals");
  return "Dados da empresa salvos.";
}
