"use client";

import { startTransition, useActionState, useEffect, useId, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BriefcaseBusiness, CalendarDays, Clock3, FileCheck2, History, Link2, Plus, UserRound, Wallet, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { projectAction } from "./actions";
import styles from "./projects.module.css";

const icons = { project: BriefcaseBusiness, stage: CalendarDays, delivery: FileCheck2, time: Clock3,
  link: Link2, cost: Wallet, note: History, maintenance: Wrench, contact: UserRound };

function Form({title,label,children,close,icon,action}: {title:string;label:string;children:ReactNode;close:()=>void;icon:keyof typeof icons;action:typeof projectAction}) {
  const [state,submit,busy]=useActionState(action,{});
  const form=useId(),router=useRouter();
  useEffect(()=>{
    if (!state.notice) return;
    if ("project" in state && state.project) router.push("/projetos?"+new URLSearchParams({projeto:state.project}));
    close();
  },[state,close,router]);
  return <CrmDialog title={title} icon={icons[icon]} onClose={close} busy={busy}
    footer={<div className="flex flex-wrap justify-end gap-2">
      <Button type="button" variant="secondary" disabled={busy} onClick={close}>Cancelar</Button>
      <Button type="submit" form={form} disabled={busy}>{busy?"Salvando…":label}</Button>
    </div>}>
    <form onSubmit={event => {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(event.currentTarget);
      startTransition(() => submit(data));
    }} id={form} className={styles.dialogForm+" space-y-3"}>
      <fieldset disabled={busy} className="grid min-w-0 gap-3">{children}</fieldset>
      {state.error && <p role="alert" className={styles.dialogError}>{state.error}</p>}
    </form>
  </CrmDialog>;
}

export function ProjectDialog({title,label,trigger,children,primary=false,initial=false,icon="project",action=projectAction}:{
  title:string;label:string;trigger?:string;children:ReactNode;primary?:boolean;initial?:boolean;icon?:keyof typeof icons;
  action?:typeof projectAction;
}) {
  const [open,setOpen]=useState(initial);
  return <>
    <Button type="button" size={primary?"default":"sm"} variant={primary?"default":"outline"} onClick={()=>setOpen(true)}>
      {primary && <Plus size={16} aria-hidden />}{trigger ?? title}
    </Button>
    {open && <Form action={action} title={title} label={label} icon={icon} close={()=>setOpen(false)}>{children}</Form>}
  </>;
}
