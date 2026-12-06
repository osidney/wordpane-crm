import { getSql } from "@/lib/db";
import { sendAccountEmail } from "@/server/mail/smtp";
import { portalUrl, type PortalRole } from "./access";

export async function portalMembers(org: string, contactId?: string) {
  const sql = getSql();
  return sql<{ id: string; email: string; role: PortalRole; name: string }[]>`
    select m.id,m.email,m.role,c.name from customer_portal_member m
    join contact c on c.organization_id=m.organization_id and c.id=m.contact_id
    where m.organization_id=${org} and m.active ${contactId ? sql`and m.contact_id=${contactId}` : sql``}
    order by c.name,m.email limit 100`;
}

export async function invitePortalMember(org: string, contactId: string, email: string, role: PortalRole, colleagueOnly = false) {
  const db = getSql();
  const [member] = await db`
    insert into customer_portal_member(organization_id,contact_id,email,role)
    select c.organization_id,c.id,${email},${role} from contact c
    where c.organization_id=${org} and c.id=${contactId} and c.archived_at is null
    on conflict(organization_id,email) do update set role=excluded.role,active=true
    where customer_portal_member.contact_id=excluded.contact_id
      and (not ${colleagueOnly} or customer_portal_member.role<>'manager')
    returning id`;
  if (!member) return "Confira o contato e o e-mail. O endereço pode estar vinculado a outro cadastro.";
  const delivered = await sendAccountEmail({ kind: "portalInvite", org, to: email, name: "", url: portalUrl() }).catch(() => false);
  return delivered ? null : "Acesso salvo. O convite não foi entregue. Confira o SMTP e reenvie.";
}

export async function revokePortalMember(org: string, id: string, contactId?: string, colleagueOnly = false) {
  await getSql().begin(async tx => {
    const scope = contactId ? tx`and contact_id=${contactId}` : tx``;
    const [member] = await tx`update customer_portal_member set active=false where organization_id=${org} and id=${id} and (not ${colleagueOnly} or role<>'manager') ${scope} returning id`;
    if (!member) return;
    await tx`delete from customer_portal_session where organization_id=${org} and member_id=${id}`;
    await tx`delete from customer_portal_code where organization_id=${org} and member_id=${id}`;
  });
}
