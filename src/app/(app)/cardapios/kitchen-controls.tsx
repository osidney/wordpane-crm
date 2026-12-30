"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Maximize2, Minimize2, Printer, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function KitchenBoard({children,shop}:{children:ReactNode;shop:string}) {
  const router=useRouter();
  const board=useRef<HTMLDivElement>(null);
  const [full,setFull]=useState(false);
  const [offline,setOffline]=useState(false);
  useEffect(()=>{
    function refresh(){
      setOffline(!navigator.onLine);
      if(document.hidden||!navigator.onLine) return;
      router.refresh();
    }
    function syncFullscreen(){ setFull(document.fullscreenElement===board.current); }
    function exit(event:KeyboardEvent){ if(event.key==="Escape") setFull(false); }
    const timer=setInterval(refresh,10000);
    window.addEventListener("online",refresh);
    window.addEventListener("offline",refresh);
    document.addEventListener("visibilitychange",refresh);
    document.addEventListener("fullscreenchange",syncFullscreen);
    document.addEventListener("keydown",exit);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener("online",refresh);
      window.removeEventListener("offline",refresh);
      document.removeEventListener("visibilitychange",refresh);
      document.removeEventListener("fullscreenchange",syncFullscreen);
      document.removeEventListener("keydown",exit);
    };
  },[router]);
  async function toggle(){
    if(full){
      if(document.fullscreenElement===board.current) await document.exitFullscreen().catch(()=>{});
      setFull(false);
    }else{
      if(board.current?.requestFullscreen) await board.current.requestFullscreen().catch(()=>{});
      setFull(true);
    }
  }
  return <div ref={board} className={full?"fixed inset-0 z-[100] overflow-y-auto bg-background p-4":"min-w-0"}>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-text-2">
        {full&&<strong className="mr-2 text-base text-foreground">Cozinha · {shop}</strong>}
        <span className={"size-2 rounded-full "+(offline?"bg-destructive":"bg-primary")} aria-hidden/>
        {offline?"Sem conexão. Verifique sua rede.":"Atualização automática a cada 10 s"}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={()=>router.refresh()}><RefreshCw size={14}/>Atualizar</Button>
        <Button variant="outline" size="sm" onClick={toggle}>{full?<><Minimize2 size={14}/>Sair da tela cheia</>:<><Maximize2 size={14}/>Tela cheia</>}</Button>
      </div>
    </div>
    {children}
  </div>;
}

// Render only plain ticket text in an isolated document, never CRM navigation or the rest of the queue.
export function PrintTicket({text,number}:{text:string;number:string}){
  const [error,setError]=useState(false);
  function print(){
    setError(false);
    const frame=document.createElement("iframe");
    frame.title="Comanda "+number;
    frame.style.cssText="position:fixed;bottom:0;left:0;width:0;height:0;border:0";
    document.body.append(frame);
    const target=frame.contentWindow;
    if(!target){frame.remove();setError(true);return;}
    const doc=target.document;
    doc.title="Pedido "+number;
    doc.documentElement.lang="pt-BR";
    const ticket=doc.createElement("pre");
    ticket.style.cssText="font:12px/1.45 monospace;width:68mm;max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere";
    ticket.textContent=text;
    doc.body.append(ticket);
    target.addEventListener("afterprint",()=>frame.remove(),{once:true});
    setTimeout(()=>frame.remove(),120000);
    try{target.focus();target.print();}catch{frame.remove();setError(true);}
  }
  return <>
    <Button size="sm" variant="outline" title="Imprimir comanda" aria-label={"Imprimir comanda do pedido "+number} onClick={print}><Printer size={15}/></Button>
    {error&&<span role="alert" className="text-sm text-danger-text">Não foi possível abrir a impressão.</span>}
  </>;
}
