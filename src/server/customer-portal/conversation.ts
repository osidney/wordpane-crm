import type { ISql } from "postgres";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { isUazGroup } from "@/lib/uaz-account";
import { sendAccountEmail, smtpEnabled } from "@/server/mail/smtp";
import { contactProfileDetail } from "@/server/contact-profile";
import { canManagePortal } from "./staff";
import { emailInput, portalRole, portalUrl } from "./access";
import {
  accessProfiles,
  accessState,
  portalIntent,
  type AccessRole,
  type PortalCard,
} from "@/lib/portal-conversation";
import { z } from "zod";

export const invitation = z
  .object({
    contactId: z.string().min(1).max(250),
    email: emailInput,
    role: portalRole,
    action: z.enum(["create", "resend"]),
    verified: z.literal(true),
  })
  .strict();

export function mayInvite(s: SessionContext) {
  return (
    !needsConversationFilter(s) &&
    canUseModule(s, "inbox", true) &&
    canManagePortal(s)
  );
}

type Row = Parameters<typeof contactProfileDetail>[0] & {
  identity: string;
  last: string | null;
};
async function candidate(sql: ISql, org: string, id: string, lock = false) {
  const [row] = await sql<
    Row[]
  >`select c.id,c.name,c.phone,c.notes,c.ai_paused as "aiPaused",c.ficha,c.directory_profile as "directoryProfile",c.wa_identity as identity,
 (select left(m.text,1200) from message m where m.organization_id=t.organization_id and m.conversation_id=t.id and m.direction='in' and m.created_at>now()-interval '24 hours' order by m.created_at desc,m.id desc limit 1) as last
 from conversation t join contact c on c.organization_id=t.organization_id and c.id=t.contact_id
 join settings_module sm on sm.organization_id=t.organization_id and sm.module='customer_portal'
 where t.organization_id=${org} and t.id=${id} and t.channel='whatsapp' and not t.is_test and c.channel='whatsapp' and c.archived_at is null
 ${lock ? sql`for share of c,t,sm` : sql``}`;
  if (!row || isUazGroup(row.identity)) return null;
  const parsed = emailInput.safeParse(contactProfileDetail(row).profile.email);
  const email = parsed.success ? parsed.data : null;
  const [match] = email
    ? await sql<
        { same: boolean; active: boolean; role: AccessRole; id: string }[]
      >`select id, contact_id=${row.id} as same,active,role from customer_portal_member where organization_id=${org} and email=${email} ${lock ? sql`for update` : sql``}`
    : [];
  return {
    contactId: row.id,
    email,
    match,
    intent: portalIntent(row.last ?? ""),
    ...accessState(email, match),
  };
}
export async function portalCard(
  org: string,
  id: string,
): Promise<PortalCard | null> {
  const row = await candidate(getSql(), org, id);
  if (!row) return null;
  return {
    email: row.email,
    role: row.role,
    status: row.status,
    intent: row.intent,
    url: portalUrl(),
    ready: await smtpEnabled(org),
  };
}
export async function inviteFromChat(
  s: SessionContext,
  id: string,
  request: z.infer<typeof invitation>,
) {
  const org = s.organizationId;
  if (!mayInvite(s) || !(await smtpEnabled(org))) return null;
  const sql = getSql();
  const audit =
    "Portal do cliente · WhatsApp · " +
    accessProfiles[request.role].label +
    " · conversa " +
    id;
  const memberId = await sql.begin(async (tx) => {
    const row = await candidate(tx, org, id, true);
    if (
      !row ||
      request.contactId !== row.contactId ||
      request.email !== row.email
    )
      return null;
    let member: string;
    if (request.action === "create") {
      if (row.status !== "available") return null;
      const [added] =
        await tx`insert into customer_portal_member(organization_id,contact_id,email,role)
 values(${org},${row.contactId},${row.email},${request.role})
 on conflict(organization_id,email) do nothing returning id`;
      if (!added) return null;
      member = added.id;
    } else {
      if (row.status !== "active" || request.role !== row.role || !row.match)
        return null;
      member = row.match.id;
    }
    await tx`insert into crm_settings_activity(organization_id,actor,action) values(${org},${s.userId},${audit + (request.action === "create" ? " · Acesso criado" : " · Reenvio solicitado")})`;
    return member;
  });
  if (!memberId) return null;
  const delivered = await sendAccountEmail({
    kind: "portalInvite",
    org,
    to: request.email,
    name: "",
    url: portalUrl(),
  }).catch(() => false);
  await sql`insert into crm_settings_activity(organization_id,actor,action) values(${org},${s.userId},${audit + (delivered ? " · Aceito pelo servidor de e-mail" : " · Falha no envio do convite")})`;
  return { delivered };
}
