"use server";

import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { profileInput } from "@/lib/contact-profile";
import { ContactProfileError, readContactProfile, writeContactProfile } from "@/server/contact-profile";
import { emailInput, endPortalSession, issuePortalCode, portalOrganization, portalPermissions, portalSession, verifyPortalCode } from "@/server/customer-portal/access";
import { createRequest, messageBody, readAttachment, replyRequest } from "@/server/customer-portal/requests";
import { invitePortalMember, revokePortalMember } from "@/server/customer-portal/members";

async function limit(action: string, key: string, max: number) {
  const ip = clientIp(await headers());
  const windowMs = 15 * 60_000;
  return checkRateLimit(`portal:${action}:ip:${ip}`, { windowMs, max: max * 4 }).allowed &&
    checkRateLimit(`portal:${action}:key:${key}`, { windowMs, max }).allowed;
}

export type PortalFormState = { error?: string; notice?: string; email?: string };

export async function requestCode(_: PortalFormState, form: FormData): Promise<PortalFormState> {
  const org = await portalOrganization();
  if (!org) notFound();
  const email = emailInput.safeParse(form.get("email"));
  if (!email.success) return { error: "Informe um e-mail válido." };
  if (!await limit("request", email.data, 5)) return { error: "Muitas tentativas. Tente novamente em alguns minutos." };
  after(() => issuePortalCode(org, email.data).catch(() => console.warn("[portal] Falha ao preparar o código de acesso.")));
  return { email: email.data, notice: "Se o e-mail tiver acesso, você vai receber um código. Confira também a caixa de spam." };
}

export async function verifyCode(_: PortalFormState, form: FormData): Promise<PortalFormState> {
  const org = await portalOrganization();
  if (!org) notFound();
  const result = z.object({ email: emailInput, code: z.string().trim().regex(/^\d{6}$/) }).safeParse(Object.fromEntries(form));
  if (!result.success) return { error: "Digite os seis números do código." };
  const { email, code } = result.data;
  if (!await limit("verify", email, 15)) return { error: "Muitas tentativas. Solicite outro código em alguns minutos." };
  if (!await verifyPortalCode(org, email, code)) return { error: "Código inválido ou expirado. Confira o e-mail ou solicite outro código." };
  const checkin = String(form.get("checkin") ?? "");
  if (checkin.split(".").length===2 && checkin.split(".").every(part=>z.uuid().safeParse(part).success))
    redirect("/portal?guia=academia&checkin="+checkin);
  const destination = z.uuid().safeParse(form.get("requestId"));
  redirect(destination.success ? "/portal?guia=solicitacoes&solicitacao=" + destination.data : "/portal");
}

export async function leavePortal() {
  await endPortalSession(await portalOrganization());
  redirect("/portal");
}

async function customer(permission: keyof ReturnType<typeof portalPermissions>) {
  const org = await portalOrganization();
  const member = org ? await portalSession(org) : null;
  if (!member || !portalPermissions(member.role)[permission]) notFound();
  return member;
}

export async function openRequest(_: PortalFormState, form: FormData): Promise<PortalFormState> {
  const member = await customer("support");
  if (!await limit("write", member.id, 12)) return { error: "Muitas solicitações. Tente novamente em alguns minutos." };
  const input = z.object({ title: z.string().trim().min(3).max(140), body: messageBody }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Informe um assunto e descreva o que a equipe precisa fazer." };
  let file;
  try { file = await readAttachment(form); }
  catch (error) { return { error: String((error as Error).message) }; }
  const id = await createRequest(member, input.data.title, input.data.body, file);
  redirect("/portal?guia=solicitacoes&solicitacao=" + id);
}

export async function addReply(id: string, _: PortalFormState, form: FormData): Promise<PortalFormState> {
  const member = await customer("support");
  if (!z.uuid().safeParse(id).success) notFound();
  if (!await limit("write", member.id, 12)) return { error: "Muitas mensagens. Tente novamente em alguns minutos." };
  const body = messageBody.safeParse(form.get("body"));
  if (!body.success) return { error: "Escreva uma resposta de até 6.000 caracteres." };
  let file;
  try { file = await readAttachment(form); }
  catch (error) { return { error: String((error as Error).message) }; }
  if (!await replyRequest(member.org, id, body.data, file, { kind: "customer", contactId: member.contactId })) notFound();
  revalidatePath("/portal");
  return { notice: "Resposta enviada à equipe." };
}

export async function savePortalProfile(_: PortalFormState, form: FormData): Promise<PortalFormState> {
  const member = await customer("manage");
  const current = await readContactProfile(member.org, member.contactId);
  if (!current) notFound();
  const { contact, profile } = current;
  const patch = Object.fromEntries(["email", "postalCode", "address", "addressNumber", "complement", "province", "city", "state", "country"]
    .filter(key => form.has(key)).map(key => [key, form.get(key)]));
  const input = profileInput.safeParse({
    name: contact.name, phone: contact.phone ?? "", notes: contact.notes ?? "", aiPaused: contact.aiPaused,
    profile: { ...profile, ...patch }, revision: form.get("revision"),
  });
  if (!input.success) return { error: input.error.issues[0]?.message ?? "Confira os dados preenchidos." };
  try { await writeContactProfile(member.org, member.contactId, input.data); }
  catch (error) {
    if (error instanceof ContactProfileError) return { error: error.message };
    throw error;
  }
  revalidatePath("/portal");
  return { notice: "Cadastro atualizado." };
}

const colleagueRole = z.enum(["support", "finance"]);

export async function inviteColleague(_: PortalFormState, form: FormData): Promise<PortalFormState> {
  const member = await customer("manage");
  if (!await limit("invite", member.id, 5)) return { error: "Limite de convites atingido. Tente novamente mais tarde." };
  const input = z.object({ email: emailInput, role: colleagueRole }).safeParse(Object.fromEntries(form));
  if (!input.success) return { error: "Informe um e-mail e selecione o acesso." };
  const error = await invitePortalMember(member.org, member.contactId, input.data.email, input.data.role, true);
  revalidatePath("/portal");
  return error ? { error } : { notice: "Convite enviado." };
}

export async function revokeColleague(id: string) {
  const member = await customer("manage");
  if (!z.uuid().safeParse(id).success) notFound();
  await revokePortalMember(member.org, id, member.contactId, true);
  revalidatePath("/portal");
}
