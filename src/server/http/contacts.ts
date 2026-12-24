import {contactLabelFilter} from "@/server/contact-label-filter"
import { birthdayKey } from "@/lib/birthday";
import { connectionAllowed } from "@/server/channels/connection-access";
import { canReadContact, contactScope } from "@/server/access/scope";
import { lockMatchingNumber } from "@/server/contact-profile";
import { contactProfileSchema, contactPhone } from "@/lib/contact-profile";
import { encryptSecret } from "@/lib/crypto";
import { PRIMARY_UAZ, uazKey, uazIdentity } from "@/lib/uaz-account";
import { uazDirectory, uazCredentials } from "@/server/uazapi/settings";
import { conSesion } from "@/server/http/compartido";
import { and, asc, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { normalizeMx } from "@/lib/meta/client";
import { digitsOnly, normalizeText } from "@/lib/search";
import { serializeContact } from "@/server/contacts";
import { publish } from "@/server/events/bus";
import { createLeadForContact } from "@/server/inbox/lead-activity";


/**
 * Búsqueda tolerante en SQL, espejo de `matchesQuery` del cliente:
 * - nombre sin acentos ni mayúsculas (`translate`, sin depender de la
 *   extensión `unaccent`, que exigiría privilegios en la BD);
 * - teléfono por DÍGITOS, para poder teclearlo como se ve ("+52 555 000…").
 */
const UNACCENT_FROM = "áàäâãéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ";
const UNACCENT_TO = "aaaaaeeeeiiiiooooouuuuncAAAAAEEEEIIIIOOOOOUUUUNC";

import { acquisitions } from "@/server/marketing/analytics/acquisition";
export const GET = conSesion(async (session, req: Request) => {
  const url = new URL(req.url);
  const q = url.searchParams.get("q")?.trim();
  const stageId = url.searchParams.get("stageId")?.trim();
  const stage = url.searchParams.get("stage")?.trim();
  const includeArchived = url.searchParams.get("archived") === "true";

  const db = getDb();

  const paginated = url.searchParams.has("page");
  const requested = Number(url.searchParams.get("page") ?? 1);
  if (paginated && (!Number.isSafeInteger(requested) || requested < 1))
    return apiError(422, "invalid_page", "Informe uma página válida.");
  const pageSize = paginated ? 25 : 200;
  const qDigits = q ? digitsOnly(q) : "";
  // El patrón viaja normalizado igual que la columna, y con los comodines de
  // LIKE escapados para que un "%" tecleado no liste todo.
  const qLike = q ? normalizeText(q).replace(/[\\%_]/g, "\\$&") : "";
  const search =
    q && q.length > 0
      ? or(
          sql`lower(translate(${schema.contact.name}, ${UNACCENT_FROM}, ${UNACCENT_TO}))
              like ${`%${qLike}%`}`,
          // Un dígito suelto barrería el directorio entero: mínimo 3.
          qDigits.length >= 3
            ? sql`regexp_replace(coalesce(${schema.contact.phone}, ''), '\\D', '', 'g')
                  like ${`%${qDigits}%`}`
            : undefined
        )
      : undefined;

  const c = schema.contact, l = schema.lead, st = schema.pipelineStage;
  const leadJoin = and(eq(l.contactId, c.id), eq(l.organizationId, c.organizationId));
  const stageJoin = and(eq(st.id, l.stageId), eq(st.organizationId, c.organizationId), isNull(l.removedFromFunnelAt));
  const priority = sql<typeof l.$inferSelect.priority>`case when ${l.removedFromFunnelAt} is null then ${l.priority} end`;
  const hasConversation = sql<boolean>`exists(select 1 from ${schema.conversation} cv where cv.organization_id = ${c.organizationId} and cv.contact_id = ${c.id} and cv.is_test = false)`;
  const filter = scoped(c.organizationId, session.organizationId, search,contactLabelFilter(url), contactScope(session),
    sql`(${c.channel} <> 'whatsapp' or ${c.waIdentity} not like '%@g.us')`,
    includeArchived ? undefined : isNull(c.archivedAt), stageId ? eq(st.id, stageId) : stage ? eq(st.name, stage) : undefined);
  const result = await db.transaction(async tx => {
    const total = paginated ? (await tx.select({n:count()}).from(c)
      .leftJoin(l,leadJoin).leftJoin(st,stageJoin).where(filter))[0]!.n : 0;
    const pages = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(requested, pages);
    const order = paginated ? [sql`case ${priority} when 'alta' then 0 when 'media' then 1 when 'baja' then 2 else 3 end`] : [];
    const rows = await tx.select({ contact:c, stageName:st.name, stageColor:st.color, priority, removedAt:l.removedFromFunnelAt, hasConversation }).from(c)
      .leftJoin(l,leadJoin).leftJoin(st,stageJoin).where(filter)
      .orderBy(...order, desc(c.updatedAt), asc(c.id)).limit(pageSize).offset((page - 1) * pageSize);
    return {rows, page, pages, total};
  }, {isolationLevel:"repeatable read", accessMode:"read only"});
  const accounts = await uazDirectory(session.organizationId);
  const origins = await acquisitions(session,result.rows.map(r=>r.contact.id));
  const contacts = result.rows.map(({contact,stageName,stageColor,priority,removedAt,hasConversation}) => ({
    acquisition: origins.get(contact.id),
    stageColor,
    hasConversation: Boolean(hasConversation),
    removedFromFunnel: Boolean(removedAt),
    accountName: !contact.waIdentity.startsWith("form:") && contact.channel === "whatsapp" ? accounts.get(uazKey(contact.waIdentity))?.name : undefined,
    ...serializeContact(contact, stageName, priority)
  }));
  return Response.json({contacts, ...(paginated ? {pagination:{page:result.page,pages:result.pages,total:result.total,pageSize}} : {})});
});

const createSchema = z.object({
  useProfileName: z.boolean().optional(),
  accountKey: z.string().max(80).optional(),
  name: z.string().trim().min(1).max(120),
  /**
   * EXIGE código de país. Un número local crearía un contacto que jamás casaría
   * con los mensajes entrantes —Meta siempre manda la identidad completa— y el
   * dueño acabaría con dos fichas de la misma persona. No se asume un país:
   * diez dígitos son válidos en varios, y asumir mal produce un número
   * silenciosamente equivocado.
   */
  phone: contactPhone.pipe(z.string().min(1,"Informe o telefone com DDI.")),
  profile: contactProfileSchema.optional(),
  notes: z.string().max(4000).optional(),
  source: z.enum(["anuncio", "organico", "referido", "conocido", "otro"]).optional(),
  /** Etapa inicial del lead; si no viene, la primera abierta del tablero. */
  stageId: z.string().min(1).optional(),
});

export const POST = conSesion(async (session, req: Request) => {
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  // 003: la identidad WhatsApp se deriva del teléfono normalizado.
  const phone = normalizeMx(body.data.phone);
  const selected = body.data.accountKey;
  if (!await connectionAllowed(session,"whatsapp:"+(selected ?? PRIMARY_UAZ)))
    return apiError(403,"account_scope","Escolha uma conexão de WhatsApp que você tenha permissão para usar.");
  if (selected && !(await uazCredentials(session.organizationId, selected)))
    return apiError(422, "account", "Selecione uma conta Uazapi ativa.");
  try {
    const response = await db.transaction(async (tx) => {
      if (body.data.stageId) {
        const stage = schema.pipelineStage;
        const [exists] = await tx
          .select({ id: stage.id })
          .from(stage)
          .where(
            scoped(
              stage.organizationId,
              session.organizationId,
              eq(stage.id, body.data.stageId),
              eq(stage.kind, "open"),
            ),
          );
        if (!exists)
          return apiError(
            422,
            "no_stage",
            "Selecione uma etapa aberta da equipe.",
          );
      }
      const duplicateResult = async (duplicate?: { id: string; name: string }) =>
        Response.json(
          {
            error: {
              code: "duplicate",
              message: "Já existe um contato com esse telefone nesta conta.",
            },
            contact: duplicate && await canReadContact(session, duplicate.id) ? duplicate : undefined,
          },
          { status: 409 },
        );
      const account = selected ?? "principal";
      const duplicate = await lockMatchingNumber(
        tx,
        session.organizationId,
        account,
        phone,
      );
      if (duplicate) return duplicateResult(duplicate);
      const inserted = await tx
        .insert(schema.contact)
        .values({
          id: newId("contact"),
          organizationId: session.organizationId,
          name: body.data.name,
          nameSource: body.data.useProfileName ? "perfil" : "manual",
          birthdayKey: body.data.profile ? birthdayKey(body.data.profile) : null,
          directoryProfile: body.data.profile
            ? encryptSecret(JSON.stringify(body.data.profile))
            : null,
          phone,
          waIdentity: selected ? uazIdentity(selected, phone) : phone,
          notes: body.data.notes ?? null,
          source: body.data.source ?? null,
        })
        // El canal entra en el target porque entra en el índice único desde 014
        // (`contact_org_channel_identity_uq`). Postgres exige que el ON CONFLICT
        // nombre EXACTAMENTE las columnas de un índice existente: sin `channel`,
        // el alta manual falla con "no unique or exclusion constraint matching".
        .onConflictDoNothing({
          target: [
            schema.contact.organizationId,
            schema.contact.channel,
            schema.contact.waIdentity,
          ],
        })
        .returning();
      if (!inserted[0]) {
        return duplicateResult(
          await lockMatchingNumber(tx, session.organizationId, account, phone),
        );
      }

      // Y su lead: un contacto sin lead es invisible en el Pipeline, que es la
      // pantalla donde se trabaja el embudo. Dar de alta a alguien y no verlo ahí
      // es la mitad de la función.
      const lead = await createLeadForContact(
        {
          organizationId: session.organizationId,
          contactId: inserted[0].id,
          stageId: body.data.stageId,
          source: "dueno",
          actorUserId: session.userId,
        },
        tx,
      );
      if (!lead) throw new Error("contact_no_stage");
      return Response.json(
        { contact: serializeContact(inserted[0]), lead: { id: lead.id } },
        { status: 201 },
      );
    });
    if (response.status === 201) publish(session.organizationId, { type: "lead.created", data: {} });
    return response;
  } catch (error) {
    if (error instanceof Error && error.message === "contact_no_stage")
      return apiError(
        422,
        "no_stage",
        "Crie uma etapa aberta no funil de vendas para adicionar a oferta.",
      );
    return apiError(
      500,
      "create_contact",
      "Não foi possível cadastrar o contato.",
    );
  }
});
