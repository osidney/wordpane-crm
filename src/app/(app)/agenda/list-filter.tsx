"use client";
import { useRouter } from "next/navigation";
import styles from "./agenda.module.css";
import type { TaskList } from "@/components/tasks/model";

export function ListFilter({lists,value,view,day}: {lists:TaskList[]; value:string; view:string; day:string}) {
  const router=useRouter();
  return <label className={styles.taskFilter}>
    Lista de tarefas
    <select value={value} onChange={e=>{
      const params=new URLSearchParams({vista:view,data:day,tipo:"task"});
      if(e.target.value) params.set("lista",e.target.value);
      router.push("/agenda?"+params.toString(),{scroll:false});
    }}>
      <option value="">Todas as listas</option>
      <option value="none">Sem lista</option>
      {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
    </select>
  </label>;
}
