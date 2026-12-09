import { processFollowups } from "./service";

export function startFollowups() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  let running=false;
  const tick=async () => {
    if (running) return;
    running=true;
    try { await processFollowups(); }
    catch (error) { console.error("[follow-up] Falha no processamento.", error instanceof Error ? error.name : ""); }
    finally { running=false; }
  };
  setInterval(()=>void tick(),15_000).unref();
}
