import { eq, gte, lt } from "drizzle-orm";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { rate, type RateDto } from "@/lib/analytics";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { addDaysISO, todayInTz } from "@/lib/time/slots";
import type { FinanceRow, FinanceState } from "@/lib/finance-ledger";
import { bookingScope, taskVisibility } from "@/server/access/scope";
import { agendaEnabled } from "@/server/agenda/flag";
import { asaasEnabled, connection } from "@/server/asaas/access";
import { financeLedger } from "@/server/asaas/finance";
import { tasksEnabled } from "@/server/tasks/access";
import { daysApart, type ResolvedPeriod } from "./period";

type Point<T extends string> = { bucket: string } & Record<T, number>;
type FinanceSeries = "received" | "confirmed" | "open" | "overdue";
type FinanceTotals = Record<FinanceSeries, number>;
type FinanceRecord = Pick<FinanceRow, "id" | "title" | "name" | "due" | "cents" | "kind" | "origin" | "state" | "invoice" | "lead">;
type BookingKind = "done" | "absent" | "cancelled" | "pending" | "upcoming";
type AgendaTotals = Record<BookingKind, number> & { confirmed: number };
type TaskTotals = { created: number; completed: number; onTime: number; withDeadline: number };

export type FinanceResultsDto = {
  environment: "sandbox" | "production";
  simulated: boolean;
  failures: number;
  current: FinanceTotals;
  previous: FinanceTotals;
  series: Point<FinanceSeries>[];
  aging: { label: string; cents: number; count: number }[];
  composition: { key: string; label: string; cents: number; count: number }[];
  records: FinanceRecord[];
  totalRecords: number;
};
export type AgendaResultsDto = {
  current: AgendaTotals;
  previous: AgendaTotals;
  attendance: RateDto;
  recordedOutcome: RateDto;
  series: Point<BookingKind>[];
  sources: { key: string; label: string; count: number }[];
  hosts: { key: string; label: string; count: number }[];
  records: { id: string; date: string; host: string | null; kind: BookingKind; source: string; confirmed: boolean }[];
  totalRecords: number;
};
export type TasksResultsDto = {
  timezone: string;
  current: TaskTotals;
  previous: TaskTotals;
  onTime: RateDto;
  pending: number;
  overdue: number;
  series: Point<"created" | "completed">[];
  records: { id: string; title: string; due: string | null }[];
};

const RECORD_LIMIT = 50;

function emptyTotals<K extends string>(keys: readonly K[]): Record<K, number> {
  return Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
}

function rangeSeries<K extends string>(period: ResolvedPeriod, keys: readonly K[]) {
  const { from, to, granularity } = period.dto;
  const byWeek = granularity !== "month";
  const points = new Map<string, Record<K, number>>();
  const keyOf = (iso: string) => byWeek ? addDaysISO(from, Math.floor(daysApart(from, iso) / 7) * 7) : iso.slice(0, 7);
  for (let date = from; date <= to; date = addDaysISO(date, byWeek ? 7 : 1)) {
    const bucket = keyOf(date);
    if (!points.has(bucket)) points.set(bucket, emptyTotals(keys));
  }
  return {
    points: () => [...points].map(([bucket, amounts]) => ({ ...amounts, bucket })),
    add(iso: string, key: K, value = 1) {
      const point = points.get(keyOf(iso));
      if (point) point[key] += value;
    },
  };
}

function within(iso: string, from: string, to: string) {
  return iso >= from && iso <= to;
}

const financeKeys = ["received", "confirmed", "open", "overdue"] as const;
function isRecordedCharge(state: FinanceState): state is FinanceSeries {
  return financeKeys.some((key) => key === state);
}

export async function resultsFinance(session: SessionContext, period: ResolvedPeriod): Promise<FinanceResultsDto | null> {
  if (!canUseModule(session, "results") || !canUseModule(session, "finance") || !asaasEnabled()) return null;
  if (!(await connection(session.organizationId))) return null;
  const ledger = await financeLedger(session.organizationId);
  const { from, to, previousFrom, previousTo } = period.dto;
  const current = emptyTotals(financeKeys);
  const previous = emptyTotals(financeKeys);
  const series = rangeSeries(period, financeKeys);
  const aging = ["1 a 7 dias", "8 a 30 dias", "31 dias ou mais"].map((label) => ({ label, cents: 0, count: 0 }));
  const composition = new Map<string, FinanceResultsDto["composition"][number]>();
  const records: FinanceRecord[] = [];
  let totalRecords = 0;
  for (const row of ledger.rows) {
    if (!isRecordedCharge(row.state)) continue;
    if (row.state === "overdue" && row.due < ledger.today) {
      const days = daysApart(row.due, ledger.today);
      const group = aging[days > 30 ? 2 : days > 7 ? 1 : 0]!;
      group.cents += row.cents;
      group.count++;
    }
    if (within(row.due, previousFrom, previousTo)) previous[row.state] += row.cents;
    if (!within(row.due, from, to)) continue;
    current[row.state] += row.cents;
    series.add(row.due, row.state, row.cents);
    const key = row.origin + row.kind;
    const group = composition.get(key) ?? { key, label: row.origin + " · " + row.kind, cents: 0, count: 0 };
    group.cents += row.cents;
    group.count++;
    composition.set(key, group);
    totalRecords++;
    if (records.length < RECORD_LIMIT) {
      const { id, title, name, due, cents, kind, origin, state, invoice, lead } = row;
      records.push({ id, title, name, due, cents, kind, origin, state, invoice, lead });
    }
  }
  return {
    current, previous, aging, records, totalRecords, series: series.points(),
    composition: [...composition.values()].sort((a, b) => b.cents - a.cents),
    environment: ledger.environment, simulated: ledger.simulated, failures: ledger.failures.length,
  };
}

const bookingKeys = ["done", "absent", "cancelled", "pending", "upcoming"] as const;

function bookingOutcome(status: string, ended: boolean): BookingKind {
  switch (status) {
    case "realizada": return "done";
    case "no_show": return "absent";
    case "cancelada": return "cancelled";
    default: return ended ? "pending" : "upcoming";
  }
}

export async function resultsAgenda(session: SessionContext, period: ResolvedPeriod): Promise<AgendaResultsDto | null> {
  if (!canUseModule(session, "results") || !canUseModule(session, "calendar") || !agendaEnabled()) return null;
  const b = schema.booking;
  const rows = await getDb().select({
    id: b.id, status: b.status, when: b.scheduledAt, duration: b.durationMinutes,
    source: b.source, host: b.hostName, attendance: b.attendance,
  }).from(b).where(scoped(
    b.organizationId, session.organizationId, eq(b.kind, "session"), eq(b.isTest, false),
    gte(b.scheduledAt, period.previousStart), lt(b.scheduledAt, period.end), bookingScope(session),
  )).orderBy(b.scheduledAt);
  const current = { ...emptyTotals(bookingKeys), confirmed: 0 };
  const previous = { ...emptyTotals(bookingKeys), confirmed: 0 };
  const series = rangeSeries(period, bookingKeys);
  const hosts = new Map<string, number>();
  const source = { manual: 0, ai: 0 };
  const records: AgendaResultsDto["records"] = [];
  const now = Date.now();
  let totalRecords = 0;
  for (const row of rows) {
    const kind = bookingOutcome(row.status, row.when.getTime() + row.duration * 60_000 <= now);
    const inRange = row.when >= period.start;
    const totals = inRange ? current : previous;
    const confirmed = row.attendance === "confirmed";
    totals[kind]++;
    if (confirmed) totals.confirmed++;
    if (!inRange) continue;
    const date = todayInTz(row.when, period.timezone);
    series.add(date, kind);
    source[row.source]++;
    if (row.host) hosts.set(row.host, (hosts.get(row.host) ?? 0) + 1);
    totalRecords++;
    if (records.length < RECORD_LIMIT) records.push({ id: row.id, date, host: row.host, kind, source: row.source, confirmed });
  }
  const finished = current.done + current.absent;
  return {
    current, previous, records, totalRecords, series: series.points(),
    attendance: rate(current.done, finished), recordedOutcome: rate(finished, finished + current.pending),
    sources: [{ key: "team", label: "Equipe e outros", count: source.manual }, { key: "ai", label: "IA", count: source.ai }],
    hosts: [...hosts].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([name, count]) => ({ key: name, label: name, count })),
  };
}

export async function resultsTasks(session: SessionContext, period: ResolvedPeriod): Promise<TasksResultsDto | null> {
  const org = session.organizationId;
  if (!canUseModule(session, "results") || !canUseModule(session, "tasks") || !(await tasksEnabled(org))) return null;
  const pg = getSql();
  const now = new Date();
  const rows = await pg<{
    id: string; title: string; status: "open" | "done"; due: Date | string | null; created: Date | string; completed: Date | string | null;
  }[]>`
    select t.id,t.title,t.status,t.due_at due,t.created_at created,t.completed_at completed
    from crm_task t
    join member m on m.organization_id=t.organization_id and m.user_id=${session.userId}
    where t.organization_id=${org} and t.parent_id is null
      and (t.creator_id=m.id or t.assignee_id=m.id or m.id=any(t.participant_ids))
      and (t.status='open' or (t.created_at >= ${period.previousStart.toISOString()}::timestamptz and t.created_at < ${period.end.toISOString()}::timestamptz)
        or (t.completed_at >= ${period.previousStart.toISOString()}::timestamptz and t.completed_at < ${period.end.toISOString()}::timestamptz))
      ${taskVisibility(pg, session)}
    order by t.due_at nulls last, t.id
  `;
  const fresh = () => ({ created: 0, completed: 0, onTime: 0, withDeadline: 0 });
  const current = fresh(), previous = fresh();
  const series = rangeSeries(period, ["created", "completed"] as const);
  const records: TasksResultsDto["records"] = [];
  let pending = 0, overdue = 0;
  for (const row of rows) {
    const due = row.due ? new Date(row.due) : null;
    if (row.status === "open") {
      pending++;
      if (due && due < now) {
        overdue++;
        if (records.length < RECORD_LIMIT) records.push({ id: row.id, title: row.title, due: due.toISOString() });
      }
    }
    for (const event of ["created", "completed"] as const) {
      if (!row[event]) continue;
      const date = new Date(row[event]!);
      if (date < period.previousStart || date >= period.end) continue;
      const inRange = date >= period.start;
      const totals = inRange ? current : previous;
      totals[event]++;
      if (event === "completed" && due) {
        totals.withDeadline++;
        if (date <= due) totals.onTime++;
      }
      if (inRange) series.add(todayInTz(date, period.timezone), event);
    }
  }
  return { timezone: period.timezone, current, previous, pending, overdue, series: series.points(), records, onTime: rate(current.onTime, current.withDeadline) };
}
