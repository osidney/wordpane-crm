"use client";
import { useActionState } from "react";
import { Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { issuerLabels, type ProposalIssuer } from "@/lib/proposal-issuer";
import { updateIssuer } from "@/server/proposals/issuer-action";

export function IssuerSettings({ initial, brand }: { initial: ProposalIssuer | null; brand: string }) {
  const [message, action, pending] = useActionState(updateIssuer, "");
  return <form action={action} className="space-y-4 rounded-2xl border bg-card p-5">
    <h2 className="flex items-center gap-2 text-lg font-semibold"><Building2 size={19} />Empresa emitente</h2>
    <p className="text-sm text-text-2">Estes dados aparecem na proposta enviada ao cliente e no PDF.</p>
    <div className="grid gap-4 sm:grid-cols-2">
      {(Object.keys(issuerLabels) as (keyof ProposalIssuer)[]).map(key => (
        <label key={key} className={"grid gap-1 text-sm " + (key === "address" ? "sm:col-span-2" : "")}>
          {issuerLabels[key]}
          <Input name={key} type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
            defaultValue={initial?.[key] ?? (key === "companyName" ? brand : "")} required={key === "companyName"} />
        </label>
      ))}
    </div>
    <Button disabled={pending}>{pending ? "Salvando…" : "Salvar dados da empresa"}</Button>
    <p role="status" className="text-sm">{message}</p>
  </form>;
}
