"use server";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { profileInput, socialLabels } from "@/lib/contact-profile";
import {
  ContactProfileError,
  readContactProfile,
  writeContactProfile,
} from "@/server/contact-profile";
import {
  portalSession,
  portalOrganization,
} from "@/server/customer-portal/access";
import { normalizeAvatar } from "@/server/customer-portal/avatar";
import type { PortalFormState } from "./actions";

async function current() {
  const org = await portalOrganization();
  const m = org && (await portalSession(org));
  if (!m) notFound();
  return m;
}

export async function updatePicture(
  _: PortalFormState,
  form: FormData,
): Promise<PortalFormState> {
  const m = await current();
  if (
    !checkRateLimit("portal:avatar:" + m.org + ":" + m.id, {
      max: 10,
      windowMs: 60000,
    }).allowed
  )
    return { error: "Aguarde um minuto para tentar novamente." };
  const remove = form.get("remove") === "1";
  const file = form.get("photo");
  const picture =
    !remove && file instanceof File ? await normalizeAvatar(file) : null;
  if (!remove && !picture)
    return {
      error:
        "Use uma foto JPG, PNG ou WebP válida de até 800 KB, com pelo menos 32 px de cada lado e até 16 megapixels.",
    };
  const db = getSql();
  await db`update customer_portal_member set avatar_encrypted=${picture ? JSON.stringify(encryptSecret(picture)) : null}::jsonb where organization_id=${m.org} and id=${m.id} and contact_id=${m.contactId} and active`;
  revalidatePath("/portal");
  return {
    notice: remove
      ? "Foto personalizada removida."
      : "Foto do portal atualizada.",
  };
}
export async function updateSocials(
  _: PortalFormState,
  form: FormData,
): Promise<PortalFormState> {
  const m = await current();
  if (m.role !== "manager") notFound();
  const record = await readContactProfile(m.org, m.contactId);
  if (!record) notFound();
  const { contact, profile } = record;
  const socials = Object.fromEntries(
    Object.keys(socialLabels)
      .filter((key) => form.has(key))
      .map((key) => [key, form.get(key)]),
  );
  const input = profileInput.safeParse({
    name: contact.name,
    phone: contact.phone ?? "",
    notes: contact.notes ?? "",
    aiPaused: contact.aiPaused,
    profile: { ...profile, socials: { ...profile.socials, ...socials } },
    revision: form.get("revision"),
  });
  if (!input.success)
    return { error: input.error.issues[0]?.message ?? "Confira os links." };
  try {
    await writeContactProfile(m.org, m.contactId, input.data);
  } catch (e) {
    if (e instanceof ContactProfileError) return { error: e.message };
    throw e;
  }
  revalidatePath("/portal");
  return { notice: "Perfis atualizados." };
}
