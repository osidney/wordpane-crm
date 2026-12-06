"use client";
import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type ActionFeedback = { notice?: string; error?: string };

export function ActionForm({ action, children, label, secondary = false }: {
  action:(state:ActionFeedback, form:FormData)=>Promise<ActionFeedback>;
  children?:ReactNode;
  label:string;
  secondary?:boolean;
}) {
  const [state,submit,pending] = useActionState(action,{});
  return <form action={submit} className="grid min-w-0 gap-3">
    {children && <fieldset className="grid min-w-0 gap-3" disabled={pending}>{children}</fieldset>}
    {state.error && <p role="alert" className="text-sm text-danger-text">{state.error}</p>}
    {state.notice && <p role="status" className="text-sm text-brand-text">{state.notice}</p>}
    <Button className="w-fit" disabled={pending} variant={secondary ? "outline" : "default"}>{pending ? "Salvando…" : label}</Button>
  </form>;
}
