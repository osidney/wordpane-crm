import type { Team } from "./agent-team";
export type Activity = {
  agent: string;
  replies: number;
  timed: number;
  elapsed: number;
  leads: number;
  wins: number;
};
export type RankMetric = "replies" | "wins" | "seconds" | "conversion";
export type Goals = NonNullable<
  NonNullable<Team["agents"][number]["policy"]>["goals"]
>;
export function score(a: Activity) {
  return {
    ...a,
    seconds: a.timed ? a.elapsed / a.timed : null,
    conversion: a.leads ? (a.wins * 100) / a.leads : null,
  };
}
export function orderBy(metric: RankMetric) {
  return (a: ReturnType<typeof score>, b: ReturnType<typeof score>) => {
    const x = a[metric],
      y = b[metric];
    if (x === null || y === null)
      return Number(x === null) - Number(y === null);
    return metric === "seconds" ? x - y : y - x;
  };
}
function blank(agent: string): Activity {
  return { agent, replies: 0, timed: 0, elapsed: 0, wins: 0, leads: 0 };
}
export function compareTeams(team: Team, rows: Activity[]) {
  const groups = team.groups ?? [];
  const included = new Map(rows.map((x) => [x.agent, x]));
  const shared = new Set(
    team.agents
      .filter((a) => groups.filter((g) => g.agents.includes(a.id)).length > 1)
      .map((a) => a.id),
  );
  const agents = team.agents.map((a) => ({
    ...score(included.get(a.id) ?? blank(a.id)),
    profile: a,
    shared: shared.has(a.id),
  }));
  const teams = groups.map((g) => {
    const totals = blank(g.id);
    const unique = agents.filter(
      (a) => !a.shared && g.agents.includes(a.agent),
    );
    for (const a of unique) {
      totals.replies += a.replies;
      totals.timed += a.timed;
      totals.elapsed += a.elapsed;
      totals.leads += a.leads;
      totals.wins += a.wins;
    }
    return {
      ...score(totals),
      name: g.name,
      count: unique.length,
      shared: g.agents.length - unique.length,
    };
  });
  return { teams, agents };
}
