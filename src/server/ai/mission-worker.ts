import { processMissions } from "./missions";
let running = false,
  started = false;
export function startMissions() {
  if (started || process.env.NEXT_PHASE === "phase-production-build") return;
  started = true;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await processMissions();
    } catch {
      console.error("Falha na verificação de missões de IA.");
    } finally {
      running = false;
    }
  }, 60000).unref();
}
