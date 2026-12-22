"use client";
import Link from "next/link";
import { Plus, Sparkles, CalendarDays } from "lucide-react";
import { useState } from "react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import styles from "./day.module.css";

export function DayShortcuts({ tasks, owner, agenda }: { tasks: boolean; owner: boolean; agenda: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.shortcuts}>
      {tasks && agenda ? (
        <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}><Plus size={17}/>Novo item</button>
      ) : tasks ? <Link href="/tarefas?nova=1"><Plus size={17}/>Nova tarefa</Link>
        : agenda ? <Link href={agenda}><CalendarDays size={17}/>Abrir agenda</Link> : null}
      {owner && <button type="button" className={styles.ask} onClick={() => window.dispatchEvent(new Event("wp:intelligence"))}>
        <Sparkles size={16}/>Perguntar ao CRM
      </button>}
      {open && tasks && agenda && (
        <CrmDialog title="Novo item" icon={Plus} onClose={() => setOpen(false)}>
          <div className={styles.shortcuts}>
            <Link href="/tarefas?nova=1"><Plus size={17}/>Nova tarefa</Link>
            <Link href={agenda}><CalendarDays size={17}/>Abrir agenda</Link>
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
