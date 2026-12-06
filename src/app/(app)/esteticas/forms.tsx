import type { ReactNode } from "react";
import { ActionForm } from "@/components/automation/action-form";
import { manageAesthetics } from "./actions";

export const field = "min-h-10 min-w-0 w-full rounded-xl border bg-background px-3 py-2 text-sm";
export const panel = "min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5";
export const grid = "grid gap-4 lg:grid-cols-2";
export const muted = "text-sm text-text-2";
export const smallLink = "inline-flex items-center gap-1.5 text-sm font-medium text-brand-text hover:underline";
export const money = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
export const shortDate = (value:string) => value.split("-").reverse().join("/");

export function Field({ label, children }:{label:string;children:ReactNode}) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{label}{children}</label>;
}

export function Section({ title, children }:{title:string;children:ReactNode}) {
  return <section className={panel}><h2 className="text-lg font-semibold">{title}</h2>{children}</section>;
}

export function Operation({ op, label, id, children, secondary }: {
  op:string;label:string;id?:string;children?:ReactNode;secondary?:boolean;
}) {
  return <ActionForm action={manageAesthetics} label={label} secondary={secondary ?? Boolean(id)}>
    <input type="hidden" name="op" value={op}/>
    {id && <input type="hidden" name="id" value={id}/>}
    {children}
  </ActionForm>;
}

export function Status({ tone = "neutral", children }:{tone?:"neutral"|"good"|"attention";children:ReactNode}) {
  const color = {neutral:"bg-muted text-text-2",good:"bg-brand-tint text-brand-text",attention:"bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200"};
  return <span className={"rounded-full px-2.5 py-1 text-xs font-medium " + color[tone]}>{children}</span>;
}
