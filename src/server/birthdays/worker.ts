import { runBirthdays } from "./service";

const globalWorker = globalThis as typeof globalThis & { birthdayTimer?: ReturnType<typeof setInterval> };
export function startBirthdays() {
  if (globalWorker.birthdayTimer) return;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await runBirthdays(); }
    catch { console.warn("[aniversários] Não foi possível consultar as automações."); }
    finally { running = false; }
  };
  globalWorker.birthdayTimer = setInterval(() => void tick(), 60_000);
  globalWorker.birthdayTimer.unref();
}
