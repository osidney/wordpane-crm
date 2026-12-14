import type { Agent } from "./agent-team";

export function splitReply(reply: string) {
  if (reply.length < 320 || reply.includes("\x60\x60\x60")) return [reply];
  const chunks: string[] = [];
  let rest = reply.trim();
  while (rest.length >= 320 && chunks.length < 2) {
    const candidates = [
      ...rest.matchAll(/\n{2,}|(?<=[.!?])\s+(?=[\p{Lu}¿¡])/gu),
    ]
      .map((x) => x.index!)
      .filter((n) => n >= 100 && rest.length - n >= 70);
    if (!candidates.length) break;
    const limit =
      rest.length / (rest.length > 750 && chunks.length === 0 ? 3 : 2);
    const cut = candidates.reduce((a, b) =>
      Math.abs(b - limit) < Math.abs(a - limit) ? b : a,
    );
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  return [...chunks, rest];
}
export function budgetStatus(a: Agent, spent: number) {
  const limit = a.policy?.monthlyBudget;
  if (!limit) return "off";
  if (spent >= limit) return "reached";
  return spent >= limit * 0.8 ? "warning" : "normal";
}
export function missingPrice(a: Agent) {
  return (
    !!a.policy?.monthlyBudget &&
    a.enabled &&
    !a.cost &&
    !(a.policy.inputRate && a.policy.outputRate)
  );
}
export function rankAgents<
  T extends {
    agent: string | null;
    threads: number;
    won: number;
    failed: number;
  },
>(data: T[]) {
  return data
    .filter((m) => m.agent && m.threads > 0)
    .sort(
      (a, b) => b.won - a.won || a.failed - b.failed || b.threads - a.threads,
    );
}
