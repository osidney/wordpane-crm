import { syncShopOrders } from "./service";

const runtime = globalThis as typeof globalThis & { shopOrdersTimer?: ReturnType<typeof setInterval> };
export function startShopOrdersWorker() {
  if (runtime.shopOrdersTimer) return;
  let busy = false;
  runtime.shopOrdersTimer = setInterval(() => {
    if (busy) return;
    busy = true;
    void syncShopOrders().catch(() => {}).finally(() => { busy = false; });
  }, 45000);
  runtime.shopOrdersTimer.unref();
}
