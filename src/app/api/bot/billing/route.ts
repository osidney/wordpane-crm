import { getBranding } from "@/server/branding";
import { createHash } from "node:crypto";
import { z } from "zod";
import { eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { parseBody, apiError } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import {
  collectionLink,
  readProfile,
  profileVersion,
} from "@/server/asaas/profile";
import { asaasEnabled, connection } from "@/server/asaas/access";
import { chargeFromProfile } from "@/server/asaas/charges";
import { BillingError } from "@/server/asaas/client";
import { todayInBrazil } from "@/server/asaas/types";
const body = z.object({
  conversationId: z.string().min(1),
  action: z.enum(["status", "link", "charge"]),
  confirmed: z.boolean().optional(),
  offerToken: z.string().max(64).optional(),
});
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!asaasEnabled()) return new Response(null, { status: 404 });
  const input = await parseBody(req, body);
  if (!input.ok) return input.response;
  const org = await resolveInstanceOrg();
  if (!org) return new Response(null, { status: 404 });
  const { conversationId, action, confirmed } = input.data;
  const { conversation: c, contact: k, lead: l, agentBillingOffer: a } = schema;
  try {
    const agent = schema.agentProfile;
    const [settings] = await getDb()
      .select({ tools: agent.tools })
      .from(agent)
      .where(scoped(agent.organizationId, org, eq(agent.enabled, true)));
    if (!settings || (settings.tools && !settings.tools.includes("cobrar")))
      throw new BillingError(
        "Habilite a cobrança nas ferramentas do agente.",
        403
      );
    const [contact] = await getDb()
      .select({ id: k.id })
      .from(c)
      .innerJoin(
        k,
        scoped(
          k.organizationId,
          org,
          eq(c.contactId, k.id),
          eq(k.aiPaused, false),
          isNull(k.archivedAt)
        )
      )
      .where(
        scoped(
          c.organizationId,
          org,
          eq(c.id, conversationId),
          eq(c.channel, "whatsapp"),
          eq(c.isTest, false),
          eq(c.archived, false),
          eq(c.aiEnabled, true),
          isNull(c.handoffAt)
        )
      );
    if (!contact)
      throw new BillingError("Conversa indisponível para cobrança.");
    const offers = await getDb()
      .select({
        id: l.id,
        terms: a.terms,
        amount: l.amountCents,
        currency: l.currency,
      })
      .from(l)
      .innerJoin(a, scoped(a.organizationId, org, eq(a.leadId, l.id)))
      .where(scoped(l.organizationId, org, eq(l.contactId, contact.id)));
    const environment = (await connection(org))?.environment;
    const fallbackCurrency = offers.some((o) => o.currency === null)
      ? (await getBranding(org)).currency
      : null;
    const eligible = offers.filter(
      (o) =>
        o.terms.amountCents === o.amount &&
        (o.currency ?? fallbackCurrency) === "BRL" &&
        o.terms.environment === environment &&
        o.terms.dueDate >= todayInBrazil()
    );
    const offer = eligible[0];
    if (eligible.length !== 1 || !offer)
      throw new BillingError(
        "Peça à equipe para revisar a oferta e autorizar uma única cobrança."
      );
    const profile = await readProfile(org, contact.id);
    const version = profile ? profileVersion(profile) : undefined;
    const ready = Boolean(profile);
    const offerToken = createHash("sha256")
      .update(
        JSON.stringify([org, conversationId, offer.id, offer.terms, version])
      )
      .digest("hex");
    if (action === "status")
      return Response.json({ ready, terms: offer.terms, offerToken });
    if (action === "link")
      return Response.json(
        ready
          ? { ready }
          : { ready, url: await collectionLink(org, contact.id) }
      );
    if (!ready || !confirmed || input.data.offerToken !== offerToken)
      throw new BillingError(
        "Confira o cadastro e obtenha o aceite do cliente."
      );
    const state = await chargeFromProfile(
      org,
      offer.id,
      offer.terms,
      version,
      conversationId
    );
    const charge = state.charges.find(
      (c) =>
        c.environment === environment &&
        c.amountCents === offer.terms.amountCents &&
        c.description === offer.terms.description &&
        c.dueDate === offer.terms.dueDate &&
        c.billingType === offer.terms.billingType
    );
    return Response.json({
      issued: Boolean(charge?.invoiceUrl),
      delivery: charge?.delivery,
      environment,
    });
  } catch (err) {
    return apiError(
      err instanceof BillingError ? err.status : 500,
      "billing_error",
      err instanceof BillingError
        ? err.message
        : "Não foi possível consultar a cobrança."
    );
  }
}
