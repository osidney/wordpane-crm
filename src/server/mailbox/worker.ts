import { deliverMailboxMessage } from "./delivery";
import { syncNextMailbox } from "./sync";

const runtime = globalThis as typeof globalThis & { mailboxTimer?: ReturnType<typeof setInterval> };
export function startMailboxWorker() {
  if (runtime.mailboxTimer) return;
  let syncBusy = false;
  let sendBusy = false;
  runtime.mailboxTimer = setInterval(() => {
    if (!syncBusy) {
      syncBusy = true;
      void syncNextMailbox().catch(() => {}).finally(() => { syncBusy = false; });
    }
    if (!sendBusy) {
      sendBusy = true;
      void deliverMailboxMessage().catch(() => {}).finally(() => { sendBusy = false; });
    }
  }, 5000);
  runtime.mailboxTimer.unref();
}
