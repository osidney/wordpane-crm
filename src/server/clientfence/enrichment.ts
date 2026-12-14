import { and, asc, eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { contactProfileDetail, isContactPayer } from "@/server/contact-profile";
import { billingDetails } from "@/lib/billing-profile";
import { fillPortalProfile, portalProfile } from "@/lib/fence-profile";
import { emptyContactProfile } from "@/lib/contact-profile";
import { internationalPhone } from "@/lib/fence-import";
import { FenceError, str } from "./api";
import { service, config } from "./service";

const c = schema.contact, l = schema.clientfenceLink, b = schema.billingProfile, cf = schema.clientfenceConnection;

export async function linkedProfiles(org: string, after: string) {
  const conf = await config(org);
  if (!conf?.enabled) throw new FenceError("Ative a Área de clientes para completar os cadastros.",409);
  const rows = await getDb().select({ id: c.id, clientId: l.clientId })
    .from(l).innerJoin(c, and(eq(c.id, l.contactId), eq(c.organizationId, l.organizationId)))
    .where(scoped(l.organizationId, org, eq(l.baseUrl, conf.baseUrl), isNull(c.archivedAt), after ? gt(c.id, after) : undefined))
    .orderBy(asc(c.id)).limit(51);
  return {revision: conf.revision, rows: rows.slice(0,50), more: rows.length > 50};
}

export async function completeLinkedProfile(org: string, id: string, clientId: number, revision: string, includeChanges = false) {
  const api = await service(org);
  if (api.conf.revision !== revision) throw new FenceError("A conexão mudou. Atualize a página.",409);
  const whereLink = scoped(l.organizationId, org, eq(l.contactId,id), eq(l.clientId,clientId),eq(l.baseUrl,api.conf.baseUrl));
  if (!(await getDb().select({ id:l.contactId }).from(l).where(whereLink)).length)
    throw new FenceError("O vínculo com a Área de clientes mudou.",409);
  const row = await api.client(clientId);
  const incoming = portalProfile(row, api.conf.documentField);
  const phone = internationalPhone(str(row.phone),str(row.phone_cc));
  return getDb().transaction(async tx => {
    const [connection] = await tx.select({revision: cf.revision}).from(cf)
      .where(scoped(cf.organizationId,org,eq(cf.enabled,true),eq(cf.revision,revision))).for("share");
    const [link] = await tx.select({id:l.contactId}).from(l).where(whereLink).for("share");
    if (!connection || !link) throw new FenceError("A conexão ou o vínculo mudou. Atualize a página.",409);
    const where = scoped(c.organizationId, org, eq(c.id,id),isNull(c.archivedAt));
    const [contact] = await tx.select().from(c).where(where).for("update");
    if (!contact) throw new FenceError("Contato indisponível.",404);
    const billingScope = scoped(b.organizationId,org,eq(b.contactId,id));
    const [stored] = await tx.select({details:b.details}).from(b).where(billingScope).for("update");
    const raw = contactProfileDetail(contact).profile;
    const before = contactProfileDetail(contact,stored?.details);
    const effective = before.profile;
    const merged = fillPortalProfile(effective,incoming);
    if (merged.conflict || fillPortalProfile(raw,incoming).conflict)
      return {count:0, conflict:true};
    const addPhone = !contact.phone && contact.channel !== "whatsapp" && !!phone;
    if (!merged.count && !addPhone) return {count:0,conflict:false};
    const next = fillPortalProfile(raw, merged.profile).profile;
    const [updated] = await tx.update(c).set({ directoryProfile: encryptSecret(JSON.stringify(next)),
      ...(addPhone ? {phone} : {}), updatedAt:new Date() }).where(where).returning();
    let encryptedPayer = stored?.details;
    if (stored?.details) {
      const payer = billingDetails.parse(JSON.parse(decryptSecret(stored.details)));
      // Complemento é o único campo opcional no cadastro completo de faturamento.
      if (isContactPayer(contact.name,contact.phone,raw,payer) && !payer.complement && merged.profile.complement) {
        encryptedPayer = encryptSecret(JSON.stringify({...payer,complement:merged.profile.complement}));
        await tx.update(b).set({details:encryptedPayer}).where(billingScope);
      }
    }
    const outcome = {count:merged.count + Number(addPhone),conflict:false};
    if (!includeChanges) return outcome;
    const after = contactProfileDetail(updated!,encryptedPayer);
    const patch = emptyContactProfile();
    patch.kind = after.profile.kind;
    for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
      if (key !== "customFields" && key !== "customSource" && key !== "socials" && key !== "people" && key !== "kind" && key !== "birthDate" && effective[key] !== after.profile[key])
        patch[key] = after.profile[key];
    }
    for (const network of Object.keys(after.profile.socials) as (keyof typeof patch.socials)[]) {
      if (effective.socials[network] !== after.profile.socials[network]) patch.socials[network] = after.profile.socials[network];
    }
    return {...outcome,changes:{patch, phone:addPhone ? phone : "", previousRevision:before.revision,revision:after.revision}};

  });
}
