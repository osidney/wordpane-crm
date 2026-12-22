import type { InboxEmail } from "@/lib/zernio-inbox";

// Baseline the first snapshot, including comments previously read or archived.
export function commentTracker() {
  const known = new Set<string>();
  let ready = false;
  return (rows: InboxEmail[]) => {
    let added = 0;
    for (const row of rows) {
      if (row.social?.section !== "comments" || known.has(row.key)) continue;
      known.add(row.key);
      if (ready && row.unread && !row.archived) added++;
    }
    ready = true;
    return added;
  };
}

export function syncNotice(pending: number, incomplete: boolean) {
  if (pending > 0)
    return (
      (pending === 1
        ? "1 publicação aguarda"
        : String(pending) + " publicações aguardam") +
      " comentários ainda não retornados pela rede. Nova consulta automática."
    );
  return incomplete
    ? "Algumas interações podem estar indisponíveis. Consulte o histórico em Marketing."
    : "";
}
