import { getSql } from "@/lib/db";
import { syncNextCatalog } from "./catalog-sync";
import { syncShopOrders } from "./service";

const runtime = globalThis as typeof globalThis & { shopOrdersTimer?: ReturnType<typeof setInterval> };

export function startShopOrdersWorker() {
  if (runtime.shopOrdersTimer) return;
  let ordersBusy = false;
  let catalogBusy = false;
  let lastCleanup = 0;
  runtime.shopOrdersTimer = setInterval(() => {
    if (!ordersBusy) {
      ordersBusy = true;
      void syncShopOrders().catch(() => {}).finally(() => { ordersBusy = false; });
    }
    // A slow provider must not delay existing order processing.
    if (Date.now()-lastCleanup>3600_000) {
      lastCleanup=Date.now();
      void getSql()`delete from shop_share where sent_at is null and created_at < now()-interval '1 day'`.catch(()=>{});
    }
    if (!catalogBusy) {
      catalogBusy = true;
      void syncNextCatalog().catch(() => {}).finally(() => { catalogBusy = false; });
    }
  }, 45000);
  runtime.shopOrdersTimer.unref();
}
