import { asc, desc, eq, gte, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { SessionContext } from "@/lib/auth/session";
import { isUazGroup } from "@/lib/uaz-account";
import { decryptSecret } from "@/lib/crypto";
import type { AgentCall } from "@/lib/agent-calls";
import {
  analyzeCustomer,
  type Contract,
  type Evidence,
  type Payment,
  type Review,
  type Turn,
} from "@/lib/customer-intelligence";
import { financeState, financeStates } from "@/lib/finance-ledger";
import { dayIsoInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { redactLearning } from "@/lib/agent-learning";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled } from "@/server/asaas/access";
import { editableMemory } from "@/server/ai/team-memory";
import { proposalsEnabled } from "@/server/proposals/access";
import { commerceEnabled } from "@/server/commerce-access";
import { listBills } from "@/server/commerce/billing";
import { consentStatus } from "@/server/campaigns/consent";

const {
  contact: p,
  conversation: c,
  message: m,
  audioNote: n,
  agentCall: a,
  asaasCharge: b,
  supportFeedback: f,
  booking: k,
  lead: l,
  agentBillingOffer: o,
} = schema;
const price = (amount: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    amount / 100,
  );
const date = (value: string) => value.split("-").reverse().join("/");
const labels = {
  requested: "Solicitado",
  pending: "Pendente",
  accepted: "Aceito",
  active: "Ativo",
  cancelled: "Cancelado",
  ended: "Encerrado",
};
const byRecent = (a: Evidence, b: Evidence) => b.at.localeCompare(a.at);
const validContact = (org: string) =>
  scoped(
    p.organizationId,
    org,
    isNull(p.archivedAt),
    sql`${p.waIdentity} not like '%@g.us'`,
    sql`not exists(select 1 from conversation restricted_chat where restricted_chat.organization_id=${org}
      and restricted_chat.contact_id=${p.id} and (restricted_chat.is_test or restricted_chat.crm_confidential))`,
  );

export async function customerList(
  s: SessionContext,
  q: string,
  offset: number,
) {
  if (s.role !== "owner") return null;
  const org = s.organizationId;
  const rows = await getDb()
    .select({
      id: p.id,
      name: p.name,
      channel: p.channel,
      last: sql<Date | null>`max(${c.lastMessageAt})`,
    })
    .from(p)
    .leftJoin(
      c,
      scoped(c.organizationId, org, eq(c.contactId, p.id), eq(c.isTest, false)),
    )
    .where(
      sql`${validContact(org)} and (position(lower(${q}::text) in lower(${p.name}))>0 or position(${q}::text in ${p.phone})>0)`,
    )
    .groupBy(p.id)
    .orderBy(sql`max(${c.lastMessageAt}) desc nulls last`, p.name, p.id)
    .limit(21)
    .offset(offset);
  return { rows: rows.slice(0, 20), more: rows.length > 20 };
}

export async function customerReport(s: SessionContext, id: string) {
  if (s.role !== "owner") return null;
  const org = s.organizationId,
    db = getDb(),
    pg = getSql();
  const [contact] = await db
    .select({ name: p.name, phone: p.phone, identity: p.waIdentity })
    .from(p)
    .where(sql`${validContact(org)} and ${eq(p.id, id)}`);
  if (!contact || isUazGroup(contact.identity)) return null;
  const now = new Date(),
    today = dayIsoInTz(now, await businessTimezone(org));
  const chat = scoped(
    c.organizationId,
    org,
    eq(c.contactId, id),
    eq(c.isTest, false),
    sql`not conversation.crm_confidential`,
  );
  const [
    threads,
    messages,
    calls,
    ratings,
    bookings,
    leads,
    charges,
    commerce,
    proposals,
    consent,
  ] = await Promise.all([
    db
      .select({ id: c.id, channel: c.channel })
      .from(c)
      .where(chat)
      .orderBy(sql`${c.lastMessageAt} desc nulls last`, c.id)
      .limit(1),
    db
      .select({
        thread: c.id,
        channel: c.channel,
        at: m.createdAt,
        direction: m.direction,
        ai: m.aiGenerated,
        text: sql<string>`left(concat_ws(' ',${m.text},${n.transcript}),700)`,
        transcribed: sql<boolean>`${n.transcript} is not null`,
      })
      .from(m)
      .innerJoin(
        c,
        scoped(c.organizationId, org, eq(m.conversationId, c.id), chat),
      )
      .leftJoin(
        n,
        scoped(
          n.organizationId,
          org,
          eq(n.messageId, m.id),
          eq(n.conversationId, c.id),
          eq(n.showTranscript, true),
        ),
      )
      .where(
        scoped(
          m.organizationId,
          org,
          ne(m.type, "revoked"),
          or(
            eq(m.direction, "in"),
            inArray(m.status, ["sent", "delivered", "read"]),
          ),
        ),
      )
      .orderBy(desc(m.createdAt), m.id)
      .limit(120),
    db
      .select({ thread: c.id, at: a.startedAt, content: a.content })
      .from(a)
      .innerJoin(
        c,
        scoped(c.organizationId, org, eq(a.conversationId, c.id), chat),
      )
      .where(scoped(a.organizationId, org))
      .orderBy(desc(a.startedAt))
      .limit(5),
    db
      .select({
        thread: c.id,
        at: f.ratedAt,
        score: f.score,
        reviewed: f.reviewedAt,
        comment: f.comment,
      })
      .from(f)
      .innerJoin(
        c,
        scoped(c.organizationId, org, eq(f.conversationId, c.id), chat),
      )
      .where(scoped(f.organizationId, org, sql`${f.ratedAt} is not null`))
      .orderBy(desc(f.ratedAt))
      .limit(10),
    agendaEnabled()
      ? db
          .select({ at: k.scheduledAt, title: k.title })
          .from(k)
          .where(
            scoped(
              k.organizationId,
              org,
              eq(k.contactId, id),
              eq(k.status, "agendada"),
              eq(k.kind, "session"),
              eq(k.isTest, false),
              gte(k.scheduledAt, now),
            ),
          )
          .orderBy(asc(k.scheduledAt))
          .limit(1)
      : [],
    db
      .select({ offer: o.terms, due: l.nextDue, action: l.nextAction })
      .from(l)
      .leftJoin(o, scoped(o.organizationId, org, eq(o.leadId, l.id)))
      .where(
        scoped(
          l.organizationId,
          org,
          eq(l.contactId, id),
          isNull(l.removedFromFunnelAt),
        ),
      )
      .limit(1),
    asaasEnabled()
      ? db
          .select({
            amount: b.amountCents,
            due: b.dueDate,
            status: b.paymentStatus,
            title: b.description,
          })
          .from(b)
          .innerJoin(
            c,
            scoped(c.organizationId, org, eq(c.id, b.conversationId), chat),
          )
          .innerJoin(
            l,
            scoped(
              l.organizationId,
              org,
              eq(l.id, b.leadId),
              eq(l.contactId, id),
            ),
          )
          .where(
            scoped(
              b.organizationId,
              org,
              eq(b.environment, "production"),
              eq(b.createState, "ready"),
              sql`${b.providerId} is not null`,
            ),
          )
          .orderBy(desc(b.createdAt))
          .limit(30)
      : [],
    commerceEnabled(org),
    proposalsEnabled(org),
    contact.phone ? consentStatus(org, contact.phone) : null,
  ]);
  const thread = threads[0]?.id;
  const [memory, agreements, bills, quotes] = await Promise.all([
    thread ? editableMemory(s, thread) : null,
    commerce
      ? pg<
          { at: Date | string; name: string; state: keyof typeof labels; ends: string }[]
        >`select created_at as at,snapshot->>'name' as name,state,ends_on::text as ends from commerce_contract where organization_id=${org} and contact_id=${id} order by created_at desc limit 30`
      : [],
    commerce ? listBills(org, id) : [],
    proposals
      ? pg<
          { at: Date | string; title: string; total: number; status: string }[]
        >`select updated_at as at,title,total_cents as total,status from crm_proposal where organization_id=${org} and contact_id=${id} and status in ('published','accepted') order by updated_at desc limit 20`
      : [],
  ]);
  const turns: Turn[] = messages.map((r) => ({
    at: r.at.toISOString(),
    direction: r.direction,
    thread: r.thread,
    text: redactLearning(r.text),
    chat: true,
    transcribed: r.transcribed,
    source: [
      r.channel,
      r.direction === "in" ? "Cliente" : r.ai ? "Agente" : "Equipe",
      r.transcribed ? "Transcrição" : "",
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  for (const row of calls) {
    const call = JSON.parse(decryptSecret(row.content)) as AgentCall;
    for (const line of call.lines.slice(-35))
      turns.push({
        thread: row.thread,
        chat: false,
        at: new Date(row.at.getTime() + (line.time ?? 0) * 1000).toISOString(),
        direction: line.speaker === "Cliente" ? "in" : "out",
        source: "Ligação · " + line.speaker,
        text: redactLearning(line.text.slice(0, 700)),
        transcribed: true,
      });
  }
  const contracts: Contract[] = agreements.map((r) => ({
    source: "Contrato",
    at: new Date(r.at).toISOString(),
    active: r.state === "active" && r.ends >= today,
    ends: r.ends,
    text: [r.name, labels[r.state], "Fim em " + date(r.ends)].join(" · "),
  }));
  const payments: Payment[] = [
    ...charges,
    ...bills.slice(0, 30).map((r) => ({
      amount: r.amount,
      due: r.date,
      title: r.title,
      status: r.providerStatus,
    })),
  ]
    .map((r) => {
      const state = financeState(r.status, r.due, today);
      return {
        at: r.due,
        source: "Cobrança · vencimento",
        text: [r.title, price(r.amount), financeStates[state]].join(" · "),
        state,
      };
    })
    .sort(byRecent);
  const reviews: Review[] = ratings.flatMap((r) =>
    r.score && r.at
      ? [
          {
            at: r.at.toISOString(),
            thread: r.thread,
            source: "Avaliação",
            text:
              r.score + "/5 · " + redactLearning(r.comment || "Sem comentário"),
            score: r.score,
            reviewed: !!r.reviewed,
          },
        ]
      : [],
  );
  const offers: Evidence[] = quotes.map((r) => ({
    at: new Date(r.at).toISOString(),
    source: r.status === "accepted" ? "Proposta aceita" : "Proposta publicada",
    text: r.title + " · " + price(r.total),
  }));
  const lead = leads[0],
    offer = lead?.offer,
    booking = bookings[0];
  if (offer?.environment === "production" && asaasEnabled())
    offers.push({
      source: "Oferta · vencimento",
      at: offer.dueDate,
      text: offer.description + " · " + price(offer.amountCents),
    });
  const next = [
    ...(booking
      ? [
          {
            at: booking.at.toISOString(),
            text: booking.title || "Agendamento",
            source: "Agenda",
          },
        ]
      : []),
    ...(lead?.due && lead.action && lead.due >= now
      ? [{ at: lead.due.toISOString(), text: lead.action, source: "Funil" }]
      : []),
  ].sort((a, b) => a.at.localeCompare(b.at))[0];
  const analysis = analyzeCustomer({
    turns,
    contracts,
    payments,
    reviews,
    consent,
    next,
    now: now.getTime(),
    today,
  });
  return {
    id,
    name: contact.name,
    thread,
    memory: memory
      ? {
          text: memory.text,
        }
      : null,
    analysis,
    next,
    turns: turns
      .filter((t) => t.text)
      .sort(byRecent)
      .slice(0, 30),
    records: [...contracts, ...payments, ...reviews, ...offers].sort(byRecent),
    proposals,
  };
}
export type CustomerReport = NonNullable<
  Awaited<ReturnType<typeof customerReport>>
>;
export type CustomerList = NonNullable<
  Awaited<ReturnType<typeof customerList>>
>;
