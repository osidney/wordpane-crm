import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { decryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { publish } from "@/server/events/bus";
import { lockFormIntake, matchingContacts, saveFormSubmission, type Submission } from "@/server/forms/intake";
import { FormError } from "@/server/forms/payload";
import { sameOriginWrite } from "@/server/zernio/inbox-extra";

const { formHook, formReceipt } = schema;
const denied = () => apiError(403, "forbidden", "Apenas administradores podem revisar os envios.");
const missing = () => apiError(404, "missing", "Envio pendente não encontrado.");
const reviewKey = z.object({ hookId: z.uuid(), fingerprint: z.string().regex(/^[a-f0-9]{64}$/) });

export const GET = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role)) return denied();
  const org = session.organizationId;
  const query = new URL(req.url).searchParams;
  const db = getDb();
  const pending = scoped(formReceipt.organizationId, org, isNotNull(formReceipt.review));
  if (query.has("fingerprint")) {
    const key = reviewKey.safeParse(Object.fromEntries(query));
    if (!key.success) return missing();
    const [row] = await db.select({ review: formReceipt.review }).from(formReceipt)
      .where(and(pending, eq(formReceipt.hookId, key.data.hookId), eq(formReceipt.fingerprint, key.data.fingerprint)));
    if (!row?.review) return missing();
    const item: Submission = JSON.parse(decryptSecret(row.review));
    const matches = await db.transaction(tx => matchingContacts(tx, org, item));
    return Response.json({ matches }, { headers: { "Cache-Control": "private, no-store" } });
  }
  const rows = await db.select({
    hookId: formReceipt.hookId, fingerprint: formReceipt.fingerprint,
    createdAt: formReceipt.createdAt, review: formReceipt.review, hook: formHook.name,
  }).from(formReceipt).innerJoin(formHook, and(eq(formHook.id, formReceipt.hookId), eq(formHook.organizationId, org)))
    .where(pending).orderBy(desc(formReceipt.createdAt)).limit(50);
  const items = rows.flatMap(({ review, ...row }) => {
    if (!review) return [];
    const { name, phone, email }: Submission = JSON.parse(decryptSecret(review));
    return [{ ...row, name, phone, email }];
  });
  return Response.json({ items }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = withAuth(async (session, req: Request) => {
  if (!canConfigure(session.role) || !sameOriginWrite(req)) return denied();
  const parsed = await parseBody(req, reviewKey.extend({ contactId: z.string().min(1).max(150).nullable() }));
  if (!parsed.ok) return parsed.response;
  const { hookId, fingerprint, contactId } = parsed.data;
  const org = session.organizationId;
  try {
    const saved = await getDb().transaction(async tx => {
      await lockFormIntake(tx, org);
      const [hook] = await tx.select().from(formHook).where(scoped(formHook.organizationId, org, eq(formHook.id, hookId))).for("update");
      if (!hook) return false;
      const where = scoped(formReceipt.organizationId, org, eq(formReceipt.hookId, hookId), eq(formReceipt.fingerprint, fingerprint));
      const [row] = await tx.select().from(formReceipt).where(where).for("update");
      if (!row?.review) return false;
      const data: Submission = JSON.parse(decryptSecret(row.review));
      const matches = contactId ? await matchingContacts(tx, org, data) : [];
      const selected = matches.find(contact => contact.id === contactId);
      if (contactId && !selected)
        throw new FormError(409, "A lista de contatos mudou. Reabra o envio para revisar.");
      const keepIdentity = selected ? {
        phone: !selected.byPhone && matches.some(contact => contact.byPhone),
        email: !selected.byEmail && matches.some(contact => contact.byEmail),
      } : undefined;
      const leadId=await saveFormSubmission(tx, hook, data, new Date(), contactId ?? undefined, keepIdentity);
      const a=schema.formAnswer;await tx.update(a).set({leadId}).where(scoped(a.organizationId,org,eq(a.hookId,hookId),eq(a.fingerprint,fingerprint),eq(a.createdAt,row.createdAt)));
      await tx.update(formReceipt).set({ review: null }).where(where);
      return true;
    });
    if (!saved) return missing();
    publish(org, { type: "lead.created", data: {} });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof FormError) return apiError(error.status, "form", error.message);
    return apiError(500, "internal", "Não foi possível vincular este envio.");
  }
});
