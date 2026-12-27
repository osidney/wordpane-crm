import { nativeSubmission } from "./studio";
import { createHash } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { trafficSource } from "@/lib/form-traffic";
import { apiError } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { profileFormFields } from "@/lib/form-mapping";
import { encryptSecret } from "@/lib/crypto";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { readSubmission, FormError } from "@/server/forms/payload";
import {
  lockFormIntake,
  matchingContacts,
  saveFormSubmission,
} from "@/server/forms/intake";
import { publish } from "@/server/events/bus";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const missing = () => apiError(404, "not_found", "Webhook não encontrado.");

export async function lookupWebhook(req: Request, token: string) {
  if (!/^[0-9a-f]{64}$/.test(token)) return missing();
  if (
    !checkRateLimit("forms-ip:" + clientIp(req.headers), {
      windowMs: 60000,
      max: 240,
    }).allowed
  )
    return apiError(429, "rate_limit", "Aguarde um minuto antes de reenviar.");
  const db = getDb(),
    { formHook } = schema;
  const [hook] = await db
    .select()
    .from(formHook)
    .where(eq(formHook.tokenHash, hash(token)));
  if (!hook) return missing();

  return hook.draft ? missing() : hook;
}
export async function receive(
  req: Request,
  hook: typeof schema.formHook.$inferSelect & { version?: number | null },
  verifiedOrigin?: Record<string, string>,
) {
  const db = getDb(),
    { formHook, formReceipt } = schema;
  try {
    const data = hook.published
      ? await nativeSubmission(req, hook.published)
      : await readSubmission(req, hook.mapping);
    if (verifiedOrigin) {
      // Em formulários nativos, respostas personalizadas não comprovam a origem do anúncio.
      if (verifiedOrigin.utm_source === "meta" || verifiedOrigin.utm_source === "google")
        data.origin = { ...verifiedOrigin };
      else Object.assign(data.origin, verifiedOrigin);
    }
    const result = await db.transaction(async (tx) => {
      const org = hook.organizationId;
      await lockFormIntake(tx, org);
      const [current] = await tx
        .select()
        .from(formHook)
        .where(scoped(formHook.organizationId, org, eq(formHook.id, hook.id)))
        .for("update");
      if (
        !current ||
        current.revision !== hook.revision ||
        (current.draft && !current.published)
      )
        throw new FormError(404, "Webhook desativado.");
      if (!current.ownerId)
        throw new FormError(409, "Configure um webhook com responsável ativo.");

      const {
        name,
        email,
        phone,
        service,
        page,
        message,
        submission,
        profile,
        extras,
      } = data;
      const previousFields = {
        name,
        email,
        phone,
        service,
        page,
        message,
        submission,
      };
      const enriched =
        Object.keys(extras).length ||
        profileFormFields.some((key) => profile[key]);
      const fingerprint = hash(
        data.submission
          ? "id:" + data.submission
          : "body:" +
              JSON.stringify(
                enriched
                  ? { ...previousFields, profile, extras }
                  : previousFields,
              ),
      );
      const match = scoped(
        formReceipt.organizationId,
        org,
        eq(formReceipt.hookId, hook.id),
        eq(formReceipt.fingerprint, fingerprint),
      );
      const [receipt] = await tx.select().from(formReceipt).where(match);
      const now = new Date();
      if (
        receipt &&
        (receipt.review ||
          data.submission ||
          now.getTime() - receipt.createdAt.getTime() < 600000)
      )
        return { duplicate: true, pending: Boolean(receipt.review) };

      const matches = await matchingContacts(tx, org, data);
      const pending = matches.length > 1 || Boolean(matches[0]?.conflict);
      if (current.published?.rotate) {
        const members = await tx
          .select({ id: schema.member.id })
          .from(schema.member)
          .where(scoped(schema.member.organizationId, org))
          .orderBy(schema.member.id);
        const n = await tx.$count(
          schema.formAnswer,
          scoped(
            schema.formAnswer.organizationId,
            org,
            eq(schema.formAnswer.hookId, current.id),
          ),
        );
        current.ownerId = members[n % members.length]?.id ?? current.ownerId;
      }
      const leadId = pending
        ? null
        : await saveFormSubmission(tx, current, data, now, matches[0]?.id);
      const answerId = crypto.randomUUID();
      await tx
        .insert(schema.formAnswer)
        .values({
          id: answerId,
          organizationId: org,
          hookId: hook.id,
          fingerprint,
          createdAt: now,
          leadId,
          content: encryptSecret(JSON.stringify(data)),
        });
      // Apenas uma versão conhecida da página pública pode receber crédito.
      // Integrações registram o canal, mas não possuem uma visualização no CRM.
      const version = hook.published && hook.version && req.headers.get("X-Form-Version") === String(hook.version)
        ? hook.version : null;
      const source = hook.published && !version ? null : trafficSource(data.origin);
      await tx.execute(sql`update form_answer set traffic_source = ${source}, form_version = ${version}
        where organization_id = ${org} and hook_id = ${hook.id} and id = ${answerId}`);
      const review = pending ? encryptSecret(JSON.stringify(data)) : null;
      if (receipt)
        await tx
          .update(formReceipt)
          .set({ createdAt: now, review })
          .where(match);
      else
        await tx
          .insert(formReceipt)
          .values({
            organizationId: org,
            hookId: hook.id,
            fingerprint,
            createdAt: now,
            review,
          });
      return { duplicate: false, pending };
    });

    if (!result.duplicate)
      publish(hook.organizationId, { type: "lead.created", data: {} });
    if (hook.published)
      return Response.json({
        success: hook.published.success,
        whatsapp: hook.published.whatsapp,
        greeting: hook.published.greeting,
      });
    return Response.json(
      {
        received: true,
        duplicate: result.duplicate,
        ...(result.pending ? { pending: true } : {}),
      },
      { status: result.duplicate ? 200 : result.pending ? 202 : 201 },
    );
  } catch (error) {
    if (error instanceof FormError)
      return apiError(error.status, "form", error.message);
    if (error instanceof SyntaxError || error instanceof TypeError)
      return apiError(422, "invalid", "Não foi possível ler o formulário.");
    return apiError(
      500,
      "internal",
      "Não foi possível registrar a oportunidade.",
    );
  }
}
