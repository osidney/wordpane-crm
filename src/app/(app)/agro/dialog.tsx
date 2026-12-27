"use client";

import { startTransition, useActionState, useEffect, useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Plus, Wheat } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { saveAgro } from "./actions";

function Form({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const [state, submit, busy] = useActionState(saveAgro, {});
  const id = useId();
  const router = useRouter();
  useEffect(() => {
    if (!state.saved) return;
    if (state.href) router.push(state.href);
    close();
  }, [state, close, router]);
  return <CrmDialog title={title} icon={Wheat} onClose={close} busy={busy} footer={
    <div className="flex justify-end gap-2">
      <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancelar</Button>
      <Button type="submit" form={id} disabled={busy}>{busy ? "Salvando…" : "Salvar"}</Button>
    </div>
  }>
    <form onSubmit={event => {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(event.currentTarget);
      startTransition(() => submit(data));
    }} id={id} className="space-y-3">
      <fieldset disabled={busy} className="grid min-w-0 gap-3">{children}</fieldset>
      {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
    </form>
  </CrmDialog>;
}

export function AgroDialog({ title, trigger, children, primary = false }: {
  title: string; trigger?: string; children: ReactNode; primary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" size={primary ? "default" : "sm"} variant={primary ? "default" : "outline"}
      onClick={() => setOpen(true)}>{primary && <Plus size={16} aria-hidden/>}{trigger ?? title}</Button>
    {open && <Form title={title} close={() => setOpen(false)}>{children}</Form>}
  </>;
}
