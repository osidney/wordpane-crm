import { getSql } from "@/lib/db";
import { applyCampaign, enabled, request } from "./campaign-adapter";

export const canGuard = () =>
  enabled() && process.env.MARKETING_ADS_AUTOPILOT === "1";

type Rule = {
  id: string;
  organization_id: string;
  owner_id: string;
  provider: string;
  account_id: string;
  campaign_id: string;
  campaign_name: string;
  manager_id: string;
  currency: string;
  timezone: string;
  threshold_cents: string;
  approved_at: Date;
  state: string;
};

// Check account ownership, data freshness, current day in account time, previous
// approval, global pause and binding again immediately before external confirmation.
async function evidence(r: Rule) {
  const db = getSql(),
    org = r.organization_id;
  const [row] = await db`select a.synced_at,
 (a.sync_error is null and a.synced_at>=now()-interval '90 minutes' and a.synced_at>g.approved_at) as fresh,
 a.currency=g.currency and a.timezone=g.timezone and m.manager_id=g.manager_id as same,
 not exists(select from ai_mission_control x where x.organization_id=g.organization_id and x.paused) and not exists(select from autonomy_control x where x.organization_id=g.organization_id and x.paused) as running,
 s.spend,s.spend*100>=g.threshold_cents as exceeded, s.same_name,
 g.expires_at<=now() as expired
 from marketing_paid_guard g join marketing_account a using(organization_id,provider,account_id)
 join marketing_access m using(organization_id,provider,account_id)
 join member u on u.organization_id=g.organization_id and u.user_id=g.owner_id and u.role='owner' and not u.team_invitation_pending
 left join lateral (select sum(d.spend) as spend,bool_and(d.campaign_name=g.campaign_name) same_name from marketing_daily d
 where d.organization_id=g.organization_id and d.provider=g.provider and d.account_id=g.account_id and d.campaign_id=g.campaign_id and d.day=(now() at time zone a.timezone)::date) s on true
 where g.organization_id=${org} and g.id=${r.id} and g.state=${r.state} and a.enabled and a.source='zernio'
 and exists(select from settings_module sm where sm.organization_id=g.organization_id and sm.module='marketing')`;
  return row;
}

export function guardDecision(row?: {
  expired?: boolean;
  fresh?: boolean;
  same?: boolean;
  running?: boolean;
  spend?: string | null;
  exceeded?: boolean;
  same_name?: boolean;
}) {
  if (!row || !row.same)
    return {
      state: "review",
      detail: "Vínculo, responsável ou permissões alterados.",
    };
  if (row.expired)
    return {
      state: "expired",
      detail: "Prazo encerrado. Revise os limites para reativar.",
    };
  if (!row.running)
    return { state: "armed", detail: "Missões ou autonomia pausadas." };
  if (!row.fresh)
    return {
      state: "armed",
      detail: "Aguardando sincronização recente após a autorização.",
    };
  if (row.spend == null)
    return {
      state: "armed",
      detail: "Sem gasto sincronizado para o dia da conta.",
    };
  if (!row.same_name)
    return {
      state: "review",
      detail: "O nome da campanha mudou. Confira o destino.",
    };
  return row.exceeded
    ? { state: "sending", detail: "Limite atingido. Solicitando pausa." }
    : { state: "armed", detail: "Investimento abaixo do limite diário." };
}

export async function tickPaidGuard() {
  if (!canGuard()) return;
  const db = getSql();
  // A lost response must not trigger a second pause after manual reactivation.
  await db`update marketing_paid_guard set state='review',detail='Confirmação pendente. Confira o status na plataforma.',changed_at=now() where state='sending' and changed_at<now()-interval '5 minutes'`;
  const rules = await db<
    Rule[]
  >`update marketing_paid_guard g set checked_at=clock_timestamp() from (
 select organization_id,id from marketing_paid_guard where state='armed' and (checked_at is null or checked_at<now()-interval '3 minutes') order by checked_at nulls first,id limit 30 for update skip locked) i
 where g.id=i.id and g.organization_id=i.organization_id returning g.*`;
  for (const r of rules) {
    const org = r.organization_id;
    const row = await evidence(r),
      decision = guardDecision(row);
    const [claimed] =
      await db`update marketing_paid_guard set observed=${row?.spend ?? null},state=${decision.state},detail=${decision.detail},changed_at=clock_timestamp() where organization_id=${org} and id=${r.id} and state='armed' returning id`;
    if (!claimed || decision.state !== "sending") continue;
    const parsed = request.safeParse({
      provider: r.provider,
      account: r.account_id,
      campaign: r.campaign_id,
      operation: "paused",
    });
    const recheck = async () =>
      canGuard() &&
      guardDecision(await evidence({ ...r, state: "sending" })).state ===
        "sending";
    const result =
      parsed.success && (await recheck())
        ? await applyCampaign(
            {
              org,
              user: r.owner_id,
              input: parsed.data,
              name: r.campaign_name,
              manager: r.manager_id,
              currency: r.currency,
              expires: Date.now() + 60000,
            },
            recheck,
          )
        : { error: "Autorização ou dados alterados. Revise a campanha." };
    await db`update marketing_paid_guard set state=${result.message ? "accepted" : "review"},detail=${result.message || result.error || "Confira o resultado na plataforma."},changed_at=clock_timestamp() where organization_id=${org} and id=${r.id} and state='sending'`;
  }
}
let started = false;
export function startPaidGuard() {
  if (
    started ||
    !canGuard() ||
    process.env.NEXT_PHASE === "phase-production-build"
  )
    return;
  started = true;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await tickPaidGuard();
    } catch {
      console.warn(
        "[marketing] Verificação da proteção de investimento adiada.",
      );
    } finally {
      busy = false;
    }
  }, 60000).unref();
}
