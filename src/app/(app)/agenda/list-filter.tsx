"use client";
import { useRouter } from "next/navigation";
import type { TaskList } from "@/components/tasks/model";

export function ListFilter({lists,value,view,day}: {lists:TaskList[]; value:string; view:string; day:string}) {
  const router=useRouter();
  return <label className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm text-text-2">
    Lista de tarefas
    <select className="max-w-full rounded-md border bg-background px-2 py-1" value={value} onChange={e=>{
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
