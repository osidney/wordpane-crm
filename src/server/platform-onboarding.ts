import { createHmac, timingSafeEqual } from "node:crypto";

export function validMetricsRequest(header: string | null, secret: string | undefined, now = Date.now()) {
  if (!secret || secret.length < 32 || !header || !/^\d{13}\.[0-9a-f]{64}$/.test(header)) return false;
  const [stamp, signature] = header.split(".");
  if (Math.abs(now - Number(stamp)) > 30000) return false;
  const expected = createHmac("sha256", secret).update("wp:onboarding:v1:" + stamp).digest();
  return timingSafeEqual(expected, Buffer.from(signature!, "hex"));
}

export type Progress = {
  status: string;
  completed: string[];
  total: number;
  last_step: string | null;
  visited: string[];
};

export function summarize(rows: Progress[]) {
  const tracked = rows.filter(r => r.status !== "legacy");
  const modules: Record<string, number> = {};
  const steps: Record<string, number> = {};
  let done = 0, total = 0;
  for (const r of tracked) {
    total += r.total;
    done += Math.min(r.total, new Set(r.completed).size);
    for (const page of new Set(r.visited)) {
      if (/^\/[a-z-]{2,32}$/.test(page)) modules[page] = (modules[page] ?? 0) + 1;
    }
    if (r.status !== "completed" && r.last_step && /^[a-zA-Z][\w-]{0,39}$/.test(r.last_step) && !(r.last_step in Object.prototype)) {
      steps[r.last_step] = (steps[r.last_step] ?? 0) + 1;
    }
  }
  return {
    users: tracked.length,
    finished: tracked.filter(r=>r.status==="completed").length,
    postponed: tracked.filter(r=>["later","dismissed"].includes(r.status)).length,
    percent: total ? Math.round(100 * done / total) : null,
    modules, steps,
  };
}
