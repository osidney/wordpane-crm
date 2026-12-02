"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export function BillingLink({ leadId }: { leadId: string }) {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    setAvailable(false);
    fetch(`/api/asaas/leads/${encodeURIComponent(leadId)}`, {
      method: "HEAD",
      signal: abort.signal,
    })
      .then((r) => {
        if (!abort.signal.aborted) setAvailable(r.ok);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [leadId]);
  if (!available) return null;
  return (
    <Link
      href={`/pipeline/${encodeURIComponent(leadId)}/cobrancas`}
      className="block rounded-md border bg-secondary px-3 py-2 text-center text-sm font-medium hover:bg-accent"
    >
      Cobranças da oferta
    </Link>
  );
}
