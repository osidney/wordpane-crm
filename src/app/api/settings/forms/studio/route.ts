import { randomBytes } from "node:crypto";
import { eq, isNotNull, desc, sql } from "drizzle-orm";
import { z } from "zod";
import { withAuth, parseBody, apiError } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret } from "@/lib/crypto";
import { studio, problem } from "@/lib/form-studio";
import { formsActive } from "@/server/forms/studio";
import { lockFormIntake, type Submission } from "@/server/forms/intake";
import { sameOriginWrite } from "@/server/zernio/inbox-extra";
const { formHook: h, formAnswer: a, member, pipelineStage: s } = schema;
const denied = () => apiError(403, "forbidden", "Acesso indisponível.");
const bad = (m: string) => apiError(422, "invalid", m);
const saveInput = z.object({
  id: z.uuid().optional(),
  revision: z.number().int().nonnegative(),
  action: z.enum(["save", "publish", "pause"]),
  draft: studio,
});
const input = z.union([
  saveInput,
  z.object({
    action: z.literal("delete"),
    id: z.uuid(),
    revision: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
  }),
]);
export const POST = withAuth(async (u, req: Request) => {
  const org = u.organizationId;
  if (
    !canConfigure(u.role) ||
    !canUseModule(u, "settings", true) ||
    needsConversationFilter(u) ||
    !sameOriginWrite(req) ||
    !(await formsActive(org))
  )
    return denied();
  const p = await parseBody(req, input);
  if (!p.ok)
    return bad(
      "Confira título, campos, número internacional do WhatsApp e prazo de retorno.",
    );
  if (p.data.action === "delete") {
    const { id, revision, total } = p.data;
    return getDb().transaction(async (tx) => {
      await lockFormIntake(tx, org);
      const [removed] = await tx
        .delete(h)
        .where(
          scoped(
            h.organizationId,
            org,
            eq(h.id, id),
            isNotNull(h.draft),
            eq(h.revision, revision),
            sql`(select count(*) from ${a} where ${a.organizationId} = ${org} and ${a.hookId} = ${id}) = ${total}`,
          ),
        )
        .returning({ id: h.id });
      return removed
        ? Response.json(removed)
        : apiError(
            409,
            "conflict",
            "O formulário ou suas respostas mudaram. Atualize a página antes de excluir.",
          );
    });
  }
  const { draft: d, action, id, revision } = p.data;
  if (action === "publish" && problem(d)) return bad(problem(d));
  return getDb().transaction(async (tx) => {
    await lockFormIntake(tx, org);
    if (
      !d.owner ||
      !(
        await tx
          .select()
          .from(member)
          .where(scoped(member.organizationId, org, eq(member.id, d.owner)))
      ).length
    )
      return bad("Selecione um responsável ativo.");
    if (
      d.stage &&
      !(
        await tx
          .select()
          .from(s)
          .where(
            scoped(
              s.organizationId,
              org,
              eq(s.id, d.stage),
              eq(s.kind, "open"),
            ),
          )
      ).length
    )
      return bad("Confira a etapa de entrada.");
    const config = {
      ownerId: d.owner,
      minutes: d.minutes,
      entryStage: d.stage || null,
      name: d.title,
    };
    const props = {
      draft: {
        ...d,
        paused: action === "pause" || (action === "save" && d.paused === true),
      },
      revision: revision + 1,
      ...(action === "publish"
        ? { ...config, published: { ...d, paused: false } }
        : action === "pause"
          ? { published: null }
          : {}),
    };
    const cols = {
      id: h.id,
      revision: h.revision,
      live: sql<boolean>`${h.published} is not null`,
      hasChanges: sql<boolean>`${h.published} is not null and (${h.draft} - 'paused') is distinct from (${h.published} - 'paused')`,
    };
    const [result] = id
      ? await tx
          .update(h)
          .set(props)
          .where(
            scoped(
              h.organizationId,
              org,
              eq(h.id, id),
              isNotNull(h.draft),
              eq(h.revision, revision),
            ),
          )
          .returning(cols)
      : await tx
          .insert(h)
          .values({
            ...config,
            ...props,
            id: crypto.randomUUID(),
            organizationId: org,
            tokenHash: randomBytes(32).toString("hex"),
          })
          .returning(cols);
    return result
      ? Response.json(result)
      : apiError(
          409,
          "conflict",
          "Outra pessoa alterou o formulário. Atualize a página antes de continuar.",
        );
  });
});
export const GET = withAuth(async (u, req: Request) => {
  const org = u.organizationId;
  if (
    !canConfigure(u.role) ||
    !canUseModule(u, "settings") ||
    needsConversationFilter(u) ||
    !(await formsActive(org))
  )
    return denied();
  const q = new URL(req.url).searchParams,
    id = q.get("id"),
    page = Number(q.get("page") || 0);
  if (!Number.isSafeInteger(page) || page < 0 || page > 100000)
    return bad("Página inválida.");
  const db = getDb(),
    scope = scoped(a.organizationId, org, id ? eq(a.hookId, id) : undefined);
  const rows = await db
    .select({
      id: a.id,
      title: h.name,
      at: a.createdAt,
      content: a.content,
      lead: a.leadId,
    })
    .from(a)
    .innerJoin(h, scoped(h.organizationId, org, eq(h.id, a.hookId)))
    .where(scope)
    .orderBy(desc(a.createdAt), desc(a.id))
    .limit(21)
    .offset(page * 20);
  // Cada negociação vinculada entra no relatório uma única vez.
  const l = schema.lead;
  const leads = await db
    .selectDistinct({
      id: l.id,
      kind: s.kind,
      amount: l.amountCents,
      currency: l.currency,
    })
    .from(a)
    .innerJoin(l, scoped(l.organizationId, org, eq(l.id, a.leadId)))
    .innerJoin(s, scoped(s.organizationId, org, eq(s.id, l.stageId)))
    .where(scope);
  const won = leads.filter((l) => l.kind === "won");
  const sums = new Map<string, number>();
  for (const l of won)
    if (l.amount !== null) {
      const code = l.currency || "Sem moeda";
      sums.set(code, (sums.get(code) || 0) + l.amount);
    }
  const totals = {
    linked: leads.length,
    won: won.length,
    amounts: Array.from(
      sums,
      ([code, n]) =>
        code +
        " " +
        (n / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 }),
    ),
  };
  return Response.json(
    {
      more: rows.length > 20,
      totals,
      rows: rows.slice(0, 20).map(({ content, ...r }) => {
        const d: Submission = JSON.parse(decryptSecret(content));
        return {
          ...r,
          name: d.name,
          details: {
            WhatsApp: d.phone,
            "E-mail": d.email,
            Serviço: d.service,
            Mensagem: d.message,
            ...d.profile,
            ...d.extras,
            ...d.origin,
          },
        };
      }),
    },
    { headers: { "Cache-Control": "private,no-store" } },
  );
});
