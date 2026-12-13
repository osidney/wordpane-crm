"use client";
import { useActionState } from "react";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { issuerLabels, type ProposalIssuer } from "@/lib/proposal-issuer";
import { updateIssuer } from "@/server/proposals/issuer-action";

export function IssuerSettings({ initial, brand }: { initial: ProposalIssuer | null; brand: string }) {
  const [message, action, pending] = useActionState(updateIssuer, "");
  return (
    <form action={action} className="overflow-hidden rounded-2xl border bg-card">
      <header className="flex items-center gap-3 border-b bg-subtle px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text" aria-hidden>
          <Building2 size={18} />
        </span>
        <div>
          <h2 className="font-semibold">Empresa emitente</h2>
          <p className="text-sm text-text-2">Estes dados aparecem na proposta enviada ao cliente e no PDF.</p>
        </div>
      </header>
      <div className="grid gap-4 p-4 sm:grid-cols-2">
        {(Object.keys(issuerLabels) as (keyof ProposalIssuer)[]).map((key) => (
          <label key={key} className={"grid min-w-0 gap-1 text-sm " + (key === "address" ? "sm:col-span-2" : "")}>
            {issuerLabels[key]}
            <Input mask={key === "cnpj" ? "cnpj" : undefined} name={key} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
              defaultValue={initial?.[key] ?? (key === "companyName" ? brand : "")} required={key === "companyName"} />
          </label>
        ))}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t bg-subtle p-4">
        <p role="status" className="text-sm text-text-2">{message}</p>
        <Button disabled={pending}>{pending ? "Salvando…" : "Salvar dados da empresa"}</Button>
      </footer>
    </form>
  );
}
