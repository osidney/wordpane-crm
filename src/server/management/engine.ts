import { reserveAutonomy, finishAutonomy } from "@/server/autonomy/gate";
import { getSql } from "@/lib/db";
import {
  type Policy,
  type Finding,
  type Effect,
  actions,
  managers,
  needsTaskConsent,
} from "@/lib/management";
import { businessTimezone } from "@/server/analytics/period";
import { published } from "@/server/ai/team-store";
import { publish } from "@/server/events/bus";
import { execute, undo } from "./execute";
import { diagnose } from "./diagnose";
import {
  type Context,
  configs,
  guard,
  log,
  plan,
  RuleError,
  fingerprint,
} from "./store";

export function permitted(p: Policy, f: Finding, automatic: boolean) {
  return (
    p.manager === f.manager &&
    p.enabled &&
    !(f.action === "task" && needsTaskConsent(p)) &&
    p.level >= (automatic ? 3 : 2) &&
    f.action !== "review" &&
    p.allowed.some((a) => a === f.action)
  );
}
export function notify(org: string, e?: Effect) {
  if (e?.action === "stage")
    publish(org, { type: "pipeline.updated", data: {} });
  if (e?.action === "assign")
    publish(org, {
      type: "conversation.updated",
      data: { conversation: { id: e.id } },
    });
}
type Mode =
  | "approve"
  | "auto"
  | "undo"
  | "resolve"
  | "dismiss"
  | "positive"
  | "negative";
export async function decide(
  c: Context,
  id: string,
  mode: Mode,
  cycle?: { revision: number; live: Finding },
) {
  const db = getSql(),
    { org, member } = c;
  const applying = mode === "approve" || mode === "auto";
  const live = cycle
    ? [cycle.live]
    : applying
      ? await diagnose(org, member)
      : [];
  const team = applying ? await published(org) : null;
  const tz = await businessTimezone(org);
  const result = await db.begin(async (tx) => {
    const state = await guard(tx, c);
    const [item] =
      await tx`select * from management_item where organization_id=${org} and id=${id} for update`;
    if (!item) throw new RuleError("Recomendação indisponível.");
    const f: Finding = item.finding,
      m = f.manager;
    if (mode === "positive" || mode === "negative") {
      const rating = mode === "positive" ? 1 : -1;
      if (item.feedback === rating) return;
      await tx`update management_item set feedback=${rating} where organization_id=${org} and id=${id}`;
      await log(
        tx,
        c,
        m,
        (rating > 0 ? "Útil · " : "Pouco útil · ") + f.title,
        id,
      );
      return;
    }
    if (mode === "undo") {
      if (item.status !== "done" || item.effect?.reversible !== "yes")
        throw new RuleError("Esta execução não permite reversão.");
      try {
        await undo(tx, org, member, item.effect);
      } catch {
        throw new RuleError(
          "A ação não pôde ser desfeita. Confira se houve alterações posteriores.",
        );
      }
      await tx`update management_item set status='undone',changed_at=now() where organization_id=${org} and id=${id}`;
      await log(tx, c, m, "Desfeito · " + f.title, id);
      return item.effect as Effect;
    }
    if (mode === "dismiss" || mode === "resolve") {
      if (!["failed", "open"].includes(item.status))
        throw new RuleError("O item já foi tratado.");
      await tx`update management_item set status=${mode === "dismiss" ? "dismissed" : "resolved"},changed_at=now() where organization_id=${org} and id=${id}`;
      await log(
        tx,
        c,
        m,
        (mode === "dismiss" ? "Dispensado · " : "Resolvido manualmente · ") +
          f.title,
        id,
      );
      return;
    }
    if (state.paused || item.status !== "open")
      throw new RuleError("Gestão pausada ou ação já tratada.");
    const [row] =
      await tx`select settings from management_policy where organization_id=${org} and manager=${m} and member_id=${member}`;
    const p: Policy = row?.settings;
    if (
      !p ||
      !permitted(p, f, mode === "auto") ||
      (cycle && p.revision !== cycle.revision)
    )
      throw new RuleError("Revise a autorização do gestor.");
    const match = live.find((x) => fingerprint(x) === item.fingerprint);
    if (!match || match.title !== f.title || match.detail !== f.detail)
      throw new RuleError("Os dados mudaram. Execute o diagnóstico novamente.");
    const agent = team?.config.agents.find(
      (a) => a.id === p.agent && a.enabled,
    );
    if (
      p.agent &&
      (!agent ||
        !team?.config.enabled ||
        !agent.permissions.includes(
          f.action === "stage"
            ? "stage"
            : f.action === "assign"
              ? "history"
              : f.action === "followup"
                ? "followup"
                : "task",
        ))
    )
      throw new RuleError(
        "Confira a equipe publicada e as permissões do agente vinculado.",
      );
    const [used] =
      await tx`select count(*) n from management_log where organization_id=${org} and manager=${m} and executed and created_at>=date_trunc('day',now() at time zone ${tz}) at time zone ${tz}`;
    if (Number(used?.n ?? p.limit) >= p.limit)
      throw new RuleError("Limite diário do gestor atingido.");
    const reservation =
      mode === "auto"
        ? await reserveAutonomy({
            org,
            area: "management",
            action: match.action,
            agent: p.agent,
            channel: p.manager,
            reference: id,
            tx,
          })
        : null;
    if (reservation && !reservation.allowed) {
      const note = "Aguardando revisão · " + reservation.reason;
      await tx`update management_item set note=${note},changed_at=now() where organization_id=${org} and id=${id}`;
      await log(tx, c, m, note + " · " + f.title, id);
      return;
    }
    const effect = await tx
      .savepoint((t) => execute(t, org, member, match, id))
      .catch(() => null);
    if (reservation?.ticket)
      await finishAutonomy(reservation.ticket, effect ? "done" : "failed", tx);
    const note = effect
      ? (mode === "auto" ? "Automático" : "Aprovado") +
        " · " +
        (agent?.name ?? managers[m]) +
        " · " +
        actions[f.action]
      : "Não executada. Confira o registro, as permissões e os módulos ativos.";
    await tx`update management_item set status=${effect ? "done" : "failed"},note=${note},effect=${effect ? JSON.stringify(effect) : null}::text::jsonb,changed_at=now() where organization_id=${org} and id=${id}`;
    await log(tx, c, m, note + " · " + f.title, id, !!effect);
    return effect;
  });
  if (result === null)
    throw new RuleError("Não foi possível executar. Revise o histórico.");
  notify(org, result);
}

export async function scan(c: Context, auto = false) {
  const db = getSql(),
    { org, member } = c;
  const found = await diagnose(org, member);
  const pending = await db.begin(async (tx) => {
    const state = await guard(tx, c);
    if (auto && state.paused) return [];
    const policies = await configs(org, tx);
    const due = auto
      ? await tx`select manager from management_policy where organization_id=${org} and member_id=${member} and next_run<=now() for update`
      : policies;
    if (!due.length) return [];
    const ids = due.map((d) => d.manager);
    const votes =
      await tx`select manager||':'||(finding->>'code') key,sum(feedback)::int n from management_item where organization_id=${org} and feedback<>0 group by 1`;
    const ranked = plan(
      found.filter((f) => ids.includes(f.manager)),
      policies,
      Object.fromEntries(votes.map((r) => [r.key, r.n])),
    );
    const list = ranked.map((f) => ({ m: f.manager, k: fingerprint(f), f }));
    await tx`update management_item set status='resolved',changed_at=now(),note='Não apareceu na última verificação.' where organization_id=${org} and manager=any(${ids}::text[]) and status='open' and not(fingerprint=any(${list.map((l) => l.k)}::text[]))`;
    const rows =
      await tx`insert into management_item(organization_id,manager,fingerprint,finding)
 select ${org},m,k,f from jsonb_to_recordset(${JSON.stringify(list)}::text::jsonb) as j(m text,k text,f jsonb)
 on conflict(organization_id,manager,fingerprint) do update set finding=excluded.finding,status='open',note='' where management_item.status='open' or (management_item.status='resolved' and management_item.note='Não apareceu na última verificação.') returning id,fingerprint`;
    await tx`update management_space set last_scan=now() where organization_id=${org}`;
    if (!auto)
      await log(
        tx,
        c,
        "director",
        "Diagnóstico manual · " + list.length + " sinais encontrados",
      );
    if (auto)
      await tx`update management_policy set next_run=now()+make_interval(mins=>greatest(5,(settings->>'minutes')::int)) where organization_id=${org} and member_id=${member} and manager=any(${ids}::text[])`;
    return !auto
      ? []
      : list.flatMap(({ m, k, f }) => {
          const p = policies.find((p) => p.manager === m),
            row = rows.find((r) => r.fingerprint === k);
          return row && p && permitted(p, f, true)
            ? [{ id: row.id, revision: p.revision, live: f }]
            : [];
        });
  });
  for (const item of pending.slice(0, 30)) {
    try {
      await decide(c, item.id, "auto", item);
    } catch (e) {
      if (!(e instanceof RuleError)) throw e;
    }
  }
}
