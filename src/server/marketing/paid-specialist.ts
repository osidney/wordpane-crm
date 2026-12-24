"use server";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { marketingOwner } from "./access";
import { canGuard } from "./paid-guard";
import { enabled, request } from "./campaign-adapter";
import { checkRateLimit } from "@/lib/rate-limit";

const create = z.strictObject({
  action: z.literal("arm"),
  approved: z.literal(true),
  name: z.string().min(1).max(1024),
  currency: z.string().regex(/^[A-Z]{3}$/),
  timezone: z.string().min(1).max(120),
  provider: z.string(),
  account: z.string(),
  campaign: z.string(),
  threshold: z.int().positive().max(10000000000),
});
const command = z.discriminatedUnion("action", [
  create,
  z.strictObject({ action: z.literal("cancel"), id: z.uuid() }),
]);

export async function paidGuardState() {
  const session = await marketingOwner();
  if (!session) return null;
  const org = session.organizationId;
  const rows =
    await getSql()`select g.*,(coalesce(c.paused,false) or coalesce(b.paused,false)) as paused from marketing_paid_guard g left join ai_mission_control c using(organization_id) left join autonomy_control b using(organization_id) where g.organization_id=${org} and (g.state in ('armed','sending') or g.id in(select id from marketing_paid_guard where organization_id=${org} order by changed_at desc limit 30)) order by (g.state='armed') desc,g.changed_at desc`;
  const changes =
    await getSql()`select x.*,u.name actor from marketing_campaign_change x left join "user" u on u.id=x.owner_id where x.organization_id=${org} order by x.created_at desc limit 30`;
  return {
    changes: changes.map((r) => ({
      id: String(r.id),
      provider: String(r.provider),
      account: String(r.account_id),
      campaign: String(r.campaign_id),
      name: String(r.campaign_name),
      action:
        r.operation === "daily"
          ? "Orçamento diário " + r.currency + " " + r.amount
          : r.operation === "active"
            ? "Retomada"
            : "Pausa",
      actor: String(r.actor || "Proprietário"),
      accepted: r.outcome === "accepted",
      date: new Date(r.created_at).toISOString(),
    })),
    automatic: canGuard(),
    manual: enabled(),
    history: rows.map((r) => ({
      id: String(r.id),
      provider: String(r.provider),
      account: String(r.account_id),
      campaign: String(r.campaign_id),
      name: String(r.campaign_name),
      currency: String(r.currency),
      threshold: Number(r.threshold_cents) / 100,
      observed: r.observed == null ? null : Number(r.observed),
      state: String(r.state),
      detail:
        r.paused && r.state === "armed"
          ? "Missões ou autonomia pausadas."
          : String(r.detail),
      approved: new Date(r.approved_at).toISOString(),
      changed: new Date(r.changed_at).toISOString(),
      expires: new Date(r.expires_at).toISOString(),
    })),
  };
}
export async function setPaidGuard(value: unknown) {
  const s = await marketingOwner(),
    q = command.safeParse(value);
  if (!s || !q.success) return "Confira as permissões e os dados da campanha.";
  const db = getSql(),
    org = s.organizationId,
    p = q.data;
  if (p.action === "cancel") {
    const [row] =
      await db`update marketing_paid_guard set state='cancelled',changed_at=now(),cancelled_by=${s.userId},detail='Proteção cancelada pelo proprietário.' where organization_id=${org} and id=${p.id} and state='armed' returning id`;
    return row
      ? "Proteção cancelada."
      : "O estado da proteção mudou. Confira o histórico.";
  }
  if (
    !canGuard() ||
    !request.safeParse({
      provider: p.provider,
      account: p.account,
      campaign: p.campaign,
      operation: "paused",
    }).success ||
    !checkRateLimit("ads-guard:" + org, { max: 10, windowMs: 60000 }).allowed
  )
    return "Proteção indisponível. Confira o destino e as permissões.";
  const [created] =
    await db`insert into marketing_paid_guard(organization_id,owner_id,provider,account_id,manager_id,campaign_id,campaign_name,currency,timezone,threshold_cents)
 select a.organization_id,${s.userId},a.provider,a.account_id,m.manager_id,${p.campaign},last.campaign_name,a.currency,a.timezone,${p.threshold}
 from marketing_account a join marketing_access m using(organization_id,provider,account_id)
 join lateral(select d.campaign_name from marketing_daily d where d.organization_id=a.organization_id and d.provider=a.provider and d.account_id=a.account_id and d.campaign_id=${p.campaign} order by d.day desc limit 1) last on true
 where a.organization_id=${org} and a.provider=${p.provider} and a.account_id=${p.account} and a.currency=${p.currency} and a.timezone=${p.timezone} and a.enabled and a.source='zernio' and m.manager_id<>'' and last.campaign_name=${p.name}
 and a.sync_error is null and a.synced_at>now()-interval '90 minutes'
 and not exists(select from ai_mission_control where organization_id=${org} and paused) and not exists(select from autonomy_control where organization_id=${org} and paused)
 on conflict do nothing returning id`;
  return created
    ? "Proteção ativada por até 30 dias."
    : "Confira a sincronização dos últimos 90 minutos, a pausa geral e as proteções existentes.";
}
import { filters } from "./access";
import { getMarketingReport } from "./analytics/queries";
import { chatJson } from "@/lib/ai";
import { advice } from "@/lib/paid-specialist";

const analysis = z.object({
  diagnosis: z.string().trim().min(1).max(700),
  nextStep: z.string().trim().min(1).max(500),
  measurement: z.string().trim().min(1).max(250),
});
const query = z.strictObject({
  selection: filters,
  campaign: z.string().min(1).max(250),
  ai: z.boolean(),
});
type Diagnosis = {
  diagnosis: string;
  nextStep: string;
  measurement: string;
  source: string;
  team: { name: string; leads: number; qualified: number; sales: number }[];
};

export async function paidDiagnosis(
  value: unknown,
): Promise<{ result?: Diagnosis; error?: string }> {
  const s = await marketingOwner(),
    parsed = query.safeParse(value);
  if (!s || !parsed.success)
    return { error: "Confira a conta e suas permissões." };
  const {
    selection: { provider, account, currency, days },
    campaign,
    ai,
  } = parsed.data;
  const org = s.organizationId;
  if (
    !provider ||
    !account ||
    !checkRateLimit("ads-diagnosis:" + org, { max: 12, windowMs: 60000 })
      .allowed
  )
    return {
      error:
        "Selecione uma campanha ou aguarde um minuto para tentar novamente.",
    };
  const report = await getMarketingReport(
    org,
    days,
    currency,
    false,
    undefined,
    provider,
    account,
    true,
    true,
  );
  const c = report.campaigns.find(
    (r) =>
      r.provider === provider && r.accountId === account && r.id === campaign,
  );
  if (!c)
    return {
      error: "Campanha indisponível neste período. Atualize os dados da conta.",
    };
  const leads = report.leads.filter(
    (l) =>
      l.provider === provider &&
      l.accountId === account &&
      l.campaignId === campaign,
  );
  const ids = leads.flatMap((l) =>
    l.conversationId ? [l.conversationId] : [],
  );
  const sql = getSql();
  const assignees = ids.length
    ? await sql`select cv.id,m.id as member_id,u.name from conversation cv
 join member m on m.id=cv.assignee_id and m.organization_id=cv.organization_id
 join "user" u on u.id=m.user_id
 where cv.organization_id=${org} and cv.id=any(${sql.array(ids)}::text[]) and not cv.is_test and not cv.crm_confidential`
    : [];
  const byConversation = new Map(assignees.map((r) => [String(r.id), r]));
  const groups = new Map<string, Diagnosis["team"][number]>();
  for (const l of leads) {
    const a = l.conversationId ? byConversation.get(l.conversationId) : null,
      key = String(a?.member_id || "");
    const row = groups.get(key) ?? {
      name: String(a?.name || "Sem responsável na conversa"),
      leads: 0,
      qualified: 0,
      sales: 0,
    };
    row.leads++;
    row.sales += Number(l.sale);
    row.qualified += Number(l.qualified);
    groups.set(key, row);
  }
  const team = [...groups.values()].sort((a, b) => b.leads - a.leads);
  const result = {
    team,
    source: "Diagnóstico por indicadores",
    diagnosis: advice(c),
    nextStep: "Compare os anúncios e confira os negócios vinculados no funil.",
    measurement:
      "Acompanhe custo por lead qualificado e receita atribuída no próximo período.",
  };
  if (!ai || process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return {
      result: {
        ...result,
        source: ai
          ? "Simulador local · análise por indicadores"
          : result.source,
      },
    };
  if (
    !checkRateLimit("marketing-ai:" + org, { max: 3, windowMs: 60000 }).allowed
  )
    return { error: "Aguarde um minuto para solicitar outra análise com IA." };
  const numbers = ({
    spend,
    impressions,
    clicks,
    leads,
    qualified,
    sales,
    revenue,
    paid,
    proposals,
  }: typeof c | (typeof c.ads)[number]) => ({
    spend,
    impressions,
    clicks,
    leads,
    qualified,
    sales,
    revenue,
    paid,
    proposals,
  });
  const response = await chatJson(
    analysis,
    [
      {
        role: "system",
        content:
          "Você é Enzo, especialista em tráfego pago. Responda em português do Brasil com JSON {diagnosis, nextStep, measurement}. Use somente os indicadores numéricos agregados enviados. Avalie custo, qualificação, conversão, receita, recebimentos e criativos por posição. Vendas são de leads do período, recebimento pode estar incompleto. Diagnóstico de até 600 caracteres com incertezas, ação concreta de até 400 caracteres e métrica de acompanhamento de até 200 caracteres. Não estime lucro nem prometa vendas. Não execute nenhuma ação e nunca sugira aumentar gastos com dados insuficientes ou desatualizados.",
      },
      {
        role: "user",
        content: JSON.stringify({
          provider,
          currency,
          days,
          from: report.start,
          to: report.end,
          freshnessWarnings: report.alerts.length,
          metrics: numbers(c),
          creatives: [...c.ads]
            .sort((a, b) => b.spend - a.spend)
            .slice(0, 5)
            .map(numbers),
        }),
      },
    ],
    {
      organizationId: org,
      usageContext: { kind: "marketing_analysis", channel: "marketing" },
      timeoutMs: 45000,
    },
  );
  if (!response.ok)
    return {
      result,
      error:
        "IA indisponível. Confira o modelo e o limite de uso da Central de IA.",
    };
  return {
    result: { ...response.data, team, source: "Enzo · análise com IA" },
  };
}
