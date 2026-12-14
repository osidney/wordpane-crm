export type Audit = {
  risk: "baixo" | "médio" | "alto";
  finding: string;
  recommendation: string;
};

export const auditLimit = 5;

export function auditCandidates<T extends { id: string }>(
  turns: T[],
  audits: Record<string, Audit>,
  errors: Record<string, string>,
) {
  return turns
    .filter((t) => !audits[t.id] && !errors[t.id])
    .slice(0, auditLimit);
}

// Only skip a record when the server confirms it cannot be evaluated.
// A credit, rate-limit or transport failure must stop the remaining calls.
export async function runAudit(
  ids: string[],
  signal: AbortSignal,
  start: (id: string, index: number) => void,
  finish: (id: string, result: Audit | string) => void,
) {
  const unique = [...new Set(ids)];
  if (unique.length > auditLimit) throw Error("Revise o tamanho do lote.");
  for (const [index, id] of unique.entries()) {
    if (signal.aborted) return;
    start(id, index);
    const response = await fetch("/api/agent/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "audit", id }),
      signal,
    });
    const body = await response.json();
    if (!response.ok) {
      const message = body.error?.message || "Não foi possível avaliar.";
      if (response.status === 422 && body.error?.code === "empty") {
        finish(id, message);
        continue;
      }
      throw Error(message);
    }
    finish(id, body);
  }
}
