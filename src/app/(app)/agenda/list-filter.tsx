"use client";
import { ListFilter as FilterIcon } from "lucide-react";
import { SectionPicker } from "@/components/ui/section-picker";
import { useRouter } from "next/navigation";
import styles from "./agenda.module.css";
import type { TaskList } from "@/components/tasks/model";

export function AgendaFilter({value, options, children}: {
  value:string; options:{value:string;label:string;href:string}[]; children:React.ReactNode;
}) {
  const router = useRouter();
  return <div className={styles.typePicker}>
    <SectionPicker mobileOnly label="Tipo de compromisso" value={value}
      options={options.map(item=>({...item,icon:FilterIcon}))}
      onChange={key=>{
        const target=options.find(option=>option.value===key);
        if (target) router.push(target.href,{scroll:false});
      }}>{children}</SectionPicker>
  </div>;
}

export function ListFilter({lists,value,view,day}: {lists:TaskList[]; value:string; view:string; day:string}) {
  const router=useRouter();
  return <label className={styles.taskFilter}>
    Lista de tarefas
    <select value={value} onChange={e=>{
      const params=new URLSearchParams(window.location.search); params.set("vista",view);params.set("data",day);params.set("tipo","task");params.delete("lista");
      if(e.target.value) params.set("lista",e.target.value);
      router.push("/agenda?"+params.toString(),{scroll:false});
    }}>
      <option value="">Todas as listas</option>
      <option value="none">Sem lista</option>
      {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  </label>;
}
