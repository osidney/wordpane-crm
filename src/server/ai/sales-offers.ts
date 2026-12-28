import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import {
  prepareProposalWrite,
  resolveProposalLead,
  ProposalError,
} from "@/server/proposals/service";
import { published, context } from "./team-store";
import { addDaysISO, todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import type { Product } from "@/lib/proposals";
import { compose, type Extra, type Offer } from "@/lib/agent-offers";
import { isUazGroup } from "@/lib/uaz-account";

export async function salesContext(org: string, thread: string) {
  const pg = getSql();
  const [row] =
    await pg`select p.id,p.wa_identity,(select t.agent from agent_turn t where t.organization_id=c.organization_id and t.conversation_id=c.id order by t.created_at desc,t.id desc limit 1) agent from conversation c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id where c.organization_id=${org} and c.id=${thread} and not c.archived and not c.is_test and p.archived_at is null`;
  if (!row || isUazGroup(row.wa_identity))
    throw new ProposalError("Conversa indisponível.", 404);
  const { config, revision } = await published(org);
  const ctx = config.enabled && row.agent ? await context(org, thread) : null;
  const a =
    ctx?.live &&
    ["auto", "copilot"].includes(config.channels[ctx.channel] ?? "")
      ? config.agents.find(
          (a) =>
            a.id === row.agent &&
            a.enabled &&
            a.permissions.includes("offer") &&
            a.permissions.includes("catalog"),
        )
      : undefined;
  const products = await pg<
    Product[]
  >`select id,name,description,unit_cents as "unitCents" from proposal_product where organization_id=${org} and archived_at is null order by name,id`;
  return {
    revision,
    contact: String(row.id),
    agent: a?.name ?? "Equipe humana",
    limit: a?.permissions.includes("discount")
      ? (a.policy?.discountPercent ?? 0)
      : 0,
    products,
  };
}

export async function readOffers(org: string, thread: string) {
  const { agent, limit, products } = await salesContext(org, thread);
  const pg = getSql();
  const pairs = await pg<
    Extra[]
  >`select base_id as base, extra_id as extra, reason from agent_complement where organization_id=${org} order by base_id,extra_id`;
  const declined =
    await pg`select extra_id from agent_declined_extra where organization_id=${org} and conversation_id=${thread}`;
  return {
    agent,
    limit,
    products: products.filter((p) => p.unitCents > 0),
    pairs,
    declined: declined.map((d) => d.extra_id),
  };
}

export async function createOffer(
  org: string,
  thread: string,
  user: string,
  order: Offer,
  approve: boolean,
) {
  const pg = getSql();
  const { contact, products, limit, revision, agent } = await salesContext(
    org,
    thread,
  );
  const date = addDaysISO(
    todayInTz(new Date(), await businessTimezone(org)),
    7,
  );
  const draft = compose(order, products, contact, date);
  if (!draft)
    throw new ProposalError(
      "Confira o preço, o total e possíveis nomes duplicados. Recarregue o catálogo.",
      409,
    );
  const fingerprint = createHash("sha256")
    .update(JSON.stringify({ order, draft, revision, limit, agent }))
    .digest("hex");
  const values = await prepareProposalWrite(org, draft);
  const stale = () =>
    new ProposalError(
      "O catálogo ou a negociação mudou. Atualize a lista antes de continuar.",
      409,
    );
  return pg.begin(async (tx) => {
    await tx`select id from organization where id=${org} for update`;
    const [current] =
      await tx`select c.contact_id,(select coalesce(max(revision),0) from agent_team_version where organization_id=${org}) revision from conversation c where c.id=${thread} and c.organization_id=${org} and not c.is_test and not c.archived for share`;
    if (current?.contact_id !== contact || current.revision !== revision)
      throw stale();
    const active = await tx<
      Product[]
    >`select id,name,description,unit_cents as "unitCents" from proposal_product where organization_id=${org} and archived_at is null for share`;
    if (
      JSON.stringify(compose(order, active, contact, date)) !==
      JSON.stringify(draft)
    )
      throw stale();
    const [existing] =
      await tx`select fingerprint,proposal_id,created_at>now()-interval '15 minutes' fresh from agent_offer_review where organization_id=${org} and conversation_id=${thread} and id=${order.id} for update`;
    if (existing && existing.fingerprint !== fingerprint) throw stale();
    if (existing?.proposal_id) return { proposal: existing.proposal_id };
    if (!existing) {
      if (approve) throw stale();
      await tx`insert into agent_offer_review(organization_id,conversation_id,id,fingerprint) values(${org},${thread},${order.id},${fingerprint})`;
    }
    if (order.discount > limit) {
      if (!approve)
        return { approval: true, limit, agent, total: values.total_cents };
      if (!existing?.fresh) throw stale();
    }
    const leadId = await resolveProposalLead(tx, org, contact);
    const [saved] =
      await tx`insert into crm_proposal ${tx({ ...values, lead_id: leadId, organization_id: org, created_by: user })} returning id`;
    if (!saved) throw stale();
    await tx`update agent_offer_review set proposal_id=${saved.id},approved_by=${approve ? user : null} where organization_id=${org} and conversation_id=${thread} and id=${order.id}`;
    return { proposal: saved.id };
  });
}
