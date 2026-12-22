import { generateTaskOccurrences } from "./recurrence";

const worker = globalThis as typeof globalThis & { taskSeriesTimer?: ReturnType<typeof setInterval> };

export function startTaskSeries() {
  if (worker.taskSeriesTimer) return;
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      if (process.env.PWA_PUSH === "on") {
        void import("@/server/push/reminders")
          .then(({ pushReminders }) => pushReminders())
          .catch(() => console.warn("[pwa] Falha na rotina de lembretes."));
      }
      await generateTaskOccurrences();
    } catch (error) {
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      console.warn("[tarefas] Não foi possível gerar as próximas ocorrências.", code ?? "worker_error");
    } finally {
      running = false;
    }
  }
  worker.taskSeriesTimer = setInterval(() => void tick(), 30_000);
  worker.taskSeriesTimer.unref();
  void tick();
}
