"use client";
import { useState } from "react";
import { request, type Task } from "./model";
import { TaskListPicker } from "./task-list-picker";

export function TaskListAssignment({task,onUpdated}: {task:Task; onUpdated:()=>void}) {
  const [busy,setBusy] = useState(false), [error,setError] = useState("");
  async function assign(id:string) {
    setBusy(true);
    setError("");
    try {
      await request("/api/tasks/"+encodeURIComponent(task.id)+"/list","PUT",{listId:id || null});
      onUpdated();
    } catch(e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  return <div><TaskListPicker label="Minha lista" disabled={busy} value={task.listId || ""} inherited={!!task.parentId} onChange={id=>void assign(id)}/>
    {error && <small role="alert">{error}</small>}</div>;
}
