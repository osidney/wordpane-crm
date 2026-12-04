"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { saveMenuOrder } from "@/app/menu-actions";
import { Button } from "@/components/ui/button";
import type { NavItem } from "@/lib/nav";

export function MenuOrganizer({items,defaults,onClose}:{items:NavItem[];defaults:NavItem[];onClose:()=>void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows,setRows] = useState(items);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  useEffect(()=>{const element=dialog.current; element?.showModal();return ()=>element?.close();},[]);
  function move(index:number,delta:number) {
    const next=[...rows];
    next.splice(index+delta,0,...next.splice(index,1));
    setRows(next);
  }
  async function save() {
    setBusy(true); setError("");
    try {
      const standard=rows.every((item,index)=>item.href===defaults[index]?.href);
      await saveMenuOrder(standard ? [] : rows.map(item=>item.href));
      onClose();
    } catch {setError("Não foi possível salvar a ordem. Tente novamente."); setBusy(false);}
  }
  return <dialog ref={dialog} aria-labelledby="organizar-menu" onCancel={e=>{e.preventDefault();if(!busy)onClose();}}
    className="m-auto max-h-[85dvh] w-[min(92vw,26rem)] overflow-auto rounded-2xl border bg-card p-5 text-foreground shadow-pop backdrop:bg-black/40">
    <header className="mb-4 flex items-center justify-between"><h2 id="organizar-menu" className="text-lg font-semibold">Organizar meu menu</h2><button disabled={busy} onClick={onClose} aria-label="Fechar"><X size={18}/></button></header>
    <ol className="divide-y">{rows.map((item,i)=><li key={item.href} className="flex items-center gap-2 py-1">
      <item.icon size={16} aria-hidden/><span className="flex-1">{item.label}</span>
      {([-1,1] as const).map(delta=>{const Icon=delta<0?ArrowUp:ArrowDown;return <button key={delta} className="rounded-md p-2 hover:bg-accent disabled:opacity-30" aria-label={(delta<0?"Subir ":"Descer ")+item.label} disabled={busy||!rows[i+delta]} onClick={()=>move(i,delta)}><Icon size={16}/></button>;})}
    </li>)}</ol>
    {error && <p role="alert">{error}</p>}
    <footer className="mt-4 flex justify-between gap-2"><Button variant="outline" disabled={busy} onClick={()=>setRows(defaults)}>Restaurar padrão</Button><Button disabled={busy} onClick={()=>void save()}>{busy?"Salvando…":"Salvar ordem"}</Button></footer>
  </dialog>;
}
