"use client";
import { buttonVariants } from "@/components/ui/button";
import Link from "next/link";
import { useEffect, useState } from "react";

export function BillingLink({ leadId, compact = false, proposal }: { leadId: string; compact?: boolean; proposal?:string }) {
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
      href={`/pipeline/${encodeURIComponent(leadId)}/cobrancas`+(proposal?"?proposta="+encodeURIComponent(proposal):"")}
      aria-label={compact && !proposal ? "Ver cobranças da oferta" : undefined}
      className={compact
        ? buttonVariants({ variant: "outline", size: "sm" })
        : "block rounded-md border bg-secondary px-3 py-2 text-center text-sm font-medium hover:bg-accent"}
    >
      {proposal ? "Cobrar pelo Asaas" : compact ? "Ver cobranças" : "Cobranças da oferta"}
    </Link>
  );
}
