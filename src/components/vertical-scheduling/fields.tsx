import type { ReactNode } from "react";
import { formFieldClass } from "@/components/ui/form-field";
import { buttonVariants } from "@/components/ui/button";
export { formFieldClass as scheduleInputClass };

export const linkClass = buttonVariants({variant:"outline"});
export const textLink = "inline-flex items-center gap-1.5 text-sm font-semibold text-brand-text hover:underline";
export const muted = "text-sm text-text-2";
export const empty = "rounded-xl border border-dashed bg-subtle p-4 text-sm text-text-2";
export const twoColumns = "grid min-w-0 items-start gap-4 xl:grid-cols-2";
export const money = new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});

export function ScheduleLabel({title,children}:{title:string;children:ReactNode}) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{title}{children}</label>;
}

export function SearchField({value,name="busca",placeholder}:{value:string;name?:string;placeholder:string}) {
  return <input type="search" name={name} maxLength={100} defaultValue={value} placeholder={placeholder}
    className={formFieldClass}/>;
}
