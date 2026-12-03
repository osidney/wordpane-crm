"use server";
import { revalidatePath } from "next/cache";
import { canConfigure } from "@/lib/auth/roles";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";

export async function completePortalReview(data: FormData) {
  const session = await getSessionOrNull();
  if (!session || !canConfigure(session.role))
    throw Error("Acesso restrito à administração.");
  const id = data.get("id");
  if (typeof id !== "string") return;
  const sql = getSql();
  if (data.get("kind") === "sale") {
    await sql`update portal_offer o set state='reviewed' from conversation c where c.id=o.conversation_id and c.organization_id=${session.organizationId} and o.code=${id} and o.state='review'`;
  } else {
    await sql`update portal_case p set state='reviewed',finished=now() from conversation c where c.id=p.conversation_id and c.organization_id=${session.organizationId} and p.id=${id} and p.state='review'`;
  }
  revalidatePath("/settings/clientfence");
}
