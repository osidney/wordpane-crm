"use client";
import Link from "next/link";
import { Plus, Sparkles, CalendarDays } from "lucide-react";
import { ActivityBell } from "@/components/ui/activity-bell";
import styles from "./day.module.css";

export function DayShortcuts({ tasks, owner, agenda }: { tasks: boolean; owner: boolean; agenda: string | null }) {
  return (
    <div className={styles.shortcuts}>
      <ActivityBell/>
      {owner && <button type="button" className={styles.ask} title="Perguntar ao CRM" aria-label="Perguntar ao CRM"
        onClick={() => window.dispatchEvent(new Event("wp:intelligence"))}><Sparkles size={16}/></button>}
      {agenda && <Link href={agenda} aria-label="Abrir agenda"><CalendarDays size={17}/><span>Abrir agenda</span></Link>}
      {tasks && <Link className={styles.newTask} href="/tarefas?nova=1"><Plus size={17}/>Nova tarefa</Link>}
    </div>
  );
}
