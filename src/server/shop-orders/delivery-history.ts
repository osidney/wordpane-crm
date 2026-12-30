import type { ShopDeliveryEvent } from "@/lib/shop-orders";

/**
 * The carriers may send a current state, a partial history or a replay. A
 * timestamp belongs to a carrier event, never to the time our worker saw it.
 * Keep different parcels and repeated, dated attempts on the same parcel.
 */
export function mergeDeliveryHistory(
  previous: readonly ShopDeliveryEvent[] = [],
  incoming: readonly ShopDeliveryEvent[] = [],
): ShopDeliveryEvent[] {
  const events: ShopDeliveryEvent[] = [];
  const latest = new Map<string, number>();
  const datedIndex = new Map<string, number>();
  function record(event: ShopDeliveryEvent) {
    const code = event.code?.trim() || null;
    const step = event.step;
    const key = step + ":" + (code ?? "");
    const time = event.at ? Date.parse(event.at) : NaN;
    const at = Number.isFinite(time) ? new Date(time).toISOString() : null;
    const existing = latest.get(key);
    if (!at && existing !== undefined) return existing;
    const exactKey = at + ":" + key;
    const duplicate = datedIndex.get(exactKey);
    if (duplicate !== undefined) return duplicate;
    // A date supplied later enriches a previously undated status.
    const idx = existing !== undefined && !events[existing]?.at ? existing : events.length;
    events[idx] = {step, at, code};
    latest.set(key, idx);
    if (at) datedIndex.set(exactKey, idx);
    return idx;
  }

  previous.forEach(record);
  const count = events.length;
  // A later poll may fill gaps before an undated snapshot. Preserve that
  // ordering via common events, e.g. [out] + [shipped, out] -> [shipped, out].
  const before = new Map<number, ShopDeliveryEvent[]>();
  let pending: ShopDeliveryEvent[] = [];
  for (const idx of new Set(incoming.map(record))) {
    if (idx >= count) pending.push(events[idx]!);
    else if (pending.length) {
      before.set(idx, pending);
      pending = [];
    }
  }
  const ordered = events.slice(0, count).flatMap((e, i) => [...(before.get(i) ?? []), e]);
  ordered.push(...pending);
  // Sort known instants, keeping undated events in their observation slots.
  const dated = ordered.filter(e => e.at !== null).sort((a, b) => a.at!.localeCompare(b.at!));
  let next = 0;
  return ordered.map(e => e.at ? dated[next++]! : e);
}

type Link = {code: string | null; url: string | null};

// A fulfillment response may contain the code without the customer URL or
// only some of the parcels. Update URLs by code, never by position.
export function mergeParcelTracking(previous: Link[], incoming: Link[]): Link[] {
  const links = new Map<string, Link>();
  for (const item of [...previous, ...incoming]) {
    if (!item.code && !item.url) continue;
    const key = item.code ? "code:" + item.code : "url:" + item.url;
    links.set(key, {code: item.code, url: item.url ?? links.get(key)?.url ?? null});
  }
  const codedUrls = new Set([...links.values()].filter(item => item.code).map(item => item.url));
  return [...links.values()].filter(item => item.code || !codedUrls.has(item.url));
}
