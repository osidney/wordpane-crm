import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { notLabContact } from "@/server/analytics/shared";
import { publish } from "@/server/events/bus";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { companyPhone, CompanyError, type Conversion } from "./company-model";

export async function convertCompany(
  org: string,
  userId: string,
  id: string,
  input: Conversion,
) {
  const db = getDb();
  const result = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${org + ":prospect-commercial"},0))`,
    );
    const [actor] = await tx.execute(
      sql`select id from member where organization_id=${org} and user_id=${userId} and not team_invitation_pending for share`,
    );
    if (!actor) throw new CompanyError(403, "Acesso indisponível.");
    const [p] = await tx.execute(
      sql`select * from prospect_company where organization_id=${org} and id=${id} for update`,
    );
    if (!p) throw new CompanyError(404, "Empresa não encontrada.");
    if (input.contactId && p.contact_id && p.contact_id !== input.contactId)
      throw new CompanyError(
        409,
        "Revise o contato que já está vinculado à empresa.",
      );
    if (p.lead_id && p.contact_id)
      return {
        leadId: String(p.lead_id),
        contactId: String(p.contact_id),
        created: false,
      };
    if (p.converted_at)
      throw new CompanyError(
        409,
        "A negociação original foi excluída do CRM. Confira o histórico da empresa.",
      );
    if (p.status === "discarded")
      throw new CompanyError(409, "Reative a empresa antes de converter.");
    const [stage] = await tx.execute(
      sql`select id from pipeline_stage where organization_id=${org} and id=${input.stageId} and funnel_id=${input.funnelId} and kind='open' for share`,
    );
    if (!stage)
      throw new CompanyError(422, "Selecione uma etapa aberta do funil.");
    const selectedOwner = input.ownerId ?? p.owner_id ?? null;
    const [owner] =
      await tx.execute(sql`select id from member where organization_id=${org} and not team_invitation_pending and
      (id=${selectedOwner} or (${selectedOwner}::text is null and user_id=${userId})) limit 1`);
    if (!owner)
      throw new CompanyError(422, "Selecione um responsável da equipe.");
    const phone =
        companyPhone(p.whatsapp as string | null) ??
        companyPhone(p.phone as string | null),
      email = String(p.email ?? "")
        .trim()
        .toLowerCase();
    const selected = input.contactId ?? (p.contact_id as string | null);
    let contactId: string;
    if (selected) {
      const [contact] = await tx.execute(
        sql`select id from contact where organization_id=${org} and id=${selected} and archived_at is null and wa_identity not like '%@g.us' and ${notLabContact(schema.contact.id)} for update`,
      );
      if (!contact) throw new CompanyError(422, "Contato indisponível.");
      contactId = selected;
    } else {
      if (!phone && !email)
        throw new CompanyError(
          422,
          "Informe telefone, e-mail ou vincule um contato existente antes de converter.",
        );
      const identity = phone || "prospect-email:" + email;
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${org + ":prospect-contact:" + identity},0))`,
      );
      const matches =
        await tx.execute(sql`select id from contact where organization_id=${org} and archived_at is null and wa_identity not like '%@g.us' and ${notLabContact(schema.contact.id)} and
        ((${phone}::text is not null and regexp_replace(phone,'[^0-9]','','g')=${phone}) or
        (${email}<>'' and lower(coalesce(ficha->>'E-mail',ficha->>'email',ficha->>'Email'))=${email})) order by id limit 2 for update`);
      if (matches.length > 1)
        throw new CompanyError(
          409,
          "Há mais de um contato correspondente. Escolha o contato na ficha.",
        );
      if (matches[0]) contactId = String(matches[0].id);
      else {
        const ficha: Record<string, string> = { Origem: "Prospecção" };
        if (email) ficha["E-mail"] = email;
        if (p.website) ficha["Site"] = String(p.website);
        if (p.cnpj) ficha["CNPJ"] = String(p.cnpj);
        const [inserted] = await tx
          .insert(schema.contact)
          .values({
            id: newId("contact"),
            organizationId: org,
            name: String(p.name),
            nameSource: "manual",
            waIdentity: identity,
            phone,
            source: "otro",
            ficha,
          })
          .onConflictDoNothing()
          .returning({ id: schema.contact.id });
        const [existing] = inserted
          ? [inserted]
          : await tx.execute(sql`select id from contact where organization_id=${org} and
          channel='whatsapp' and wa_identity=${identity} and archived_at is null and wa_identity not like '%@g.us' and ${notLabContact(schema.contact.id)} for update`);
        if (!existing)
          throw new CompanyError(
            409,
            "O contato correspondente está arquivado.",
          );
        contactId = String(existing.id);
      }
    }
    const [existing] = await tx
      .select()
      .from(schema.lead)
      .where(
        scoped(
          schema.lead.organizationId,
          org,
          eq(schema.lead.isPrimary, true),
          eq(schema.lead.contactId, contactId),
        ),
      )
      .for("update");
    if (existing?.removedFromFunnelAt)
      throw new CompanyError(
        409,
        "O contato possui uma negociação removida do funil de vendas.",
      );
    if (existing && existing.stageId !== input.stageId)
      throw new CompanyError(
        409,
        "Este contato já possui uma negociação em outra etapa. Selecione a etapa atual para vinculá-la.",
      );
    const created = existing
      ? null
      : await createLeadForContact(
          {
            organizationId: org,
            contactId,
            stageId: input.stageId,
            at: new Date(),
            actorUserId: userId,
            source: "dueno",
          },
          tx,
        );
    const leadId = existing?.id ?? created?.id;
    if (!leadId)
      throw new CompanyError(
        409,
        "O contato acabou de receber uma negociação. Atualize e tente novamente.",
      );
    const [other] = await tx.execute(
      sql`select id from prospect_company where organization_id=${org} and lead_id=${leadId} and id<>${id}
        union all select company_id from prospect_deal where organization_id=${org} and lead_id=${leadId} and company_id<>${id}`,
    );
    if (other)
      throw new CompanyError(
        409,
        "Essa negociação já está vinculada a outra empresa ou unidade.",
      );
    const [origin] = await tx.execute(
      sql`select service,search_id from prospect_discovery where organization_id=${org} and company_id=${id} and removed_at is null order by found_at,search_id limit 1`,
    );
    const service =
      String(
        origin?.service || existing?.serviceName || "Negociação principal",
      ).trim() || "Negociação principal";
    if (
      existing?.serviceName &&
      existing.serviceName.trim().toLowerCase() !== service.toLowerCase()
    )
      throw new CompanyError(
        409,
        "O cartão principal trata de outro serviço. Use Negociação por serviço para manter os dois separados.",
      );
    const [attribution] =
      await tx.execute(sql`insert into prospect_deal(organization_id,company_id,contact_id,lead_id,search_id,service,actor_id)
      values (${org},${id},${contactId},${leadId},${origin?.search_id ?? null},${service},${userId})
      on conflict do nothing returning lead_id`);
    if (!attribution)
      throw new CompanyError(
        409,
        "Já existe uma negociação vinculada para esse serviço.",
      );
    const title = String(
      input.nextAction ??
        p.next_action ??
        "Primeiro contato · " + (origin?.service || p.name),
    ).slice(0, 500);
    const due = new Date(
      (input.nextDue ?? p.next_due ?? Date.now() + 86400000) as string | number,
    );
    const nextOwner = String(owner.id);
    if (!existing?.nextAction) {
      await tx
        .update(schema.lead)
        .set({
          ...(created
            ? {
                dealTitle: service,
                serviceName: service,
                dealOwnerId: nextOwner,
              }
            : {}),
          nextAction: title,
          nextDue: due,
          nextOwner,
          nextVersion: sql`${schema.lead.nextVersion}+1`,
          updatedAt: new Date(),
        })
        .where(
          scoped(schema.lead.organizationId, org, eq(schema.lead.id, leadId)),
        );
      await tx.insert(schema.leadActivity).values({
        id: randomUUID(),
        leadId,
        actorId: userId,
        kind: "scheduled",
        body: title,
        due,
      });
    }
    await tx.insert(schema.leadActivity).values({
      id: randomUUID(),
      leadId,
      actorId: userId,
      kind: "note",
      body: ["Prospecção · " + p.name, origin?.service, p.notes]
        .filter(Boolean)
        .join("\n"),
    });
    await tx.execute(sql`update prospect_company set contact_id=${contactId},lead_id=${leadId},converted_at=now(),status='qualified',
      owner_id=${existing?.nextOwner ?? nextOwner},next_action=${existing?.nextAction ?? title},
      next_due=${existing?.nextDue?.toISOString() ?? due.toISOString()},updated_at=now() where organization_id=${org} and id=${id}`);
    return { leadId, contactId, created: !!created };
  });
  publish(org, { type: "lead.created", data: {} });
  return result;
}
