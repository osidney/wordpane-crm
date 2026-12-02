"use client";
import Link from "next/link";
import { useEffect, useState } from "react";

export function BillingLink({ leadId, compact = false }: { leadId: string; compact?: boolean }) {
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
      aria-label={compact ? "Ver cobranças da oferta" : undefined}
      className={compact
        ? "inline-flex min-h-6 items-center rounded-sm text-xs font-medium text-brand-text underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:outline focus-visible:outline-2"
        : "block rounded-md border bg-secondary px-3 py-2 text-center text-sm font-medium hover:bg-accent"}
    >
      {compact ? "Ver cobranças" : "Cobranças da oferta"}
    </Link>
  );
}
