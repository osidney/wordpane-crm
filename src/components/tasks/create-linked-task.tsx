"use client";
import Link from "next/link";
import { useContext } from "react";
import { ListTodo } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { TasksModuleContext } from "./module-context";
import type { LinkKind } from "./model";

export function CreateLinkedTask({kind,id,title}:{kind:LinkKind;id:string;title:string}) {
  const enabled = useContext(TasksModuleContext);
  if (!enabled) return null;
  const query = new URLSearchParams({nova:"1",tipo:kind,origem:id,titulo:title});
  return <Link href={"/tarefas?" + query} className={buttonVariants({size:"sm",variant:"outline"})}>
    <ListTodo size={15} aria-hidden /> Criar tarefa
  </Link>;
}
