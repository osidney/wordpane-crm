"use client";
import { useRouter } from "next/navigation";
import { useEffect,useState } from "react";
export function CancelSend({id}:{id:string}) {
  const router=useRouter(), [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function cancel(){
    if (!window.confirm("Cancelar o envio desta mensagem?")) return;
    setBusy(true);
    try {
      const res=await fetch("/api/agenda/chat",{method:"DELETE",headers:{"content-type":"application/json"},body:JSON.stringify({id})});
      if(!res.ok) throw new Error((await res.json()).error?.message);
      router.refresh();
    } catch(e){setError(e instanceof Error?e.message:"Falha ao cancelar.");}
    finally {setBusy(false);}
  }
  return <><button className="text-xs text-danger-text underline" disabled={busy} onClick={()=>void cancel()}>Cancelar envio</button>{error && <span role="alert">{error}</span>}</>;
}

export function CancelMeeting({id,title}:{id:string;title:string}) {
  const router = useRouter();
  const [confirming,setConfirming]=useState(false), [busy,setBusy]=useState(false), [error,setError]=useState("");
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      const res=await fetch("/api/bookings/"+encodeURIComponent(id),{method:"PATCH",headers:{"content-type":"application/json"},body:JSON.stringify({action:"cancel"})});
      if (!res.ok) throw new Error((await res.json()).error?.message || "Falha ao cancelar a reunião.");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao cancelar a reunião.");
      setBusy(false);
    }
  }
  return confirming ? <div className="basis-full rounded-lg border bg-subtle p-3 text-foreground">
    <p>Cancelar a reunião “{title}”?</p>
    <div className="mt-2 flex flex-wrap gap-4">
      <button disabled={busy} onClick={()=>{setConfirming(false);setError("");}}>Manter reunião</button>
      <button className="text-danger-text underline" disabled={busy} onClick={()=>void confirm()}>{busy?"Cancelando…":"Confirmar cancelamento"}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </div> : <button className="text-xs text-danger-text underline" onClick={()=>setConfirming(true)}>Cancelar reunião</button>;
}

export function RefreshAgenda() {
  const router = useRouter();
  useEffect(() => {
    const refresh = () => { if(document.visibilityState==="visible") router.refresh(); };
    const timer=setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return () => {clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[router]);
  return null;
}
