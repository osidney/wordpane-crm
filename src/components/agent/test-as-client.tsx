"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
export function TestAsClient(){
 const [open,show]=useState(false),[text,set]=useState(""),[busy,wait]=useState(false),[reply,result]=useState("");
 return <div><Button type="button" size="sm" variant="outline" onClick={()=>show(!open)}>Testar como cliente</Button>
 {open && <div className="mt-2 space-y-2 rounded-md border p-3"><label className="block text-sm">Mensagem de teste<textarea className="mt-1 block w-full rounded border bg-background p-2" maxLength={2000} value={text} onChange={e=>set(e.target.value)}/></label>
 <Button type="button" size="sm" disabled={!text.trim()||busy} onClick={async()=>{
 wait(true);result("");try{const r=await fetch("/api/agent/simulate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({turns:[text]})});
 const d=await r.json();const t=d.turns?.[0];result(!r.ok?d.error?.message??"Falha na simulação.":[...(t?.replies??[]),...(t?.actions??[]).map((a:{type:string})=>a.type==="handoff"?"Encaminhada para a equipe":a.type==="booking"?"Agendamento de teste":"Etapa alterada"),t?.error].filter(Boolean).join("\n")||"O agente não respondeu.");}
 catch{result("Falha de conexão.");}finally{wait(false);}
 }}>{busy?"Testando…":"Simular com o perfil salvo"}</Button><p role="status" className="whitespace-pre-wrap text-sm">{reply}</p></div>}</div>;
}
