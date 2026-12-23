"use client";
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { CustomizationHeading } from "./customization-heading";
import { Button } from "@/components/ui/button";

export function PlatformLink({initial,pending,blocked}:{blocked:boolean;initial:string|null;pending?:{account:string;origin:string;id:string}}){
  const [origin,setOrigin]=useState(initial);
  const [disabled,setDisabled]=useState(blocked);
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [request,setRequest]=useState(pending);
  const [message,setMessage]=useState("");
  return <div className="border-t">
    <CustomizationHeading icon={KeyRound} title="Acesso pela área de clientes"
      description={origin ? "Entrada integrada autorizada para "+origin : request?"Há uma solicitação de acesso aguardando sua aprovação.":disabled?"Entrada bloqueada. Para autorizar novamente, solicite o vínculo pela área de clientes.":"O titular com o mesmo e-mail pode entrar pelo painel WordPane. Outros vínculos exigem sua autorização."}/>
    <div className="grid gap-3 p-4 text-sm">
      {!open && (origin || request || !disabled) && <Button type="button" variant="outline" className="justify-self-start" onClick={()=>{setMessage("");setOpen(true);}}>
        {origin?"Desvincular acesso":request?"Revisar solicitação":"Bloquear entrada automática"}</Button>}
      {open && <form className="grid max-w-md gap-3" onSubmit={async e=>{
        e.preventDefault();
        const form=e.currentTarget;
        const password=new FormData(form).get("password");
        form.reset();setBusy(true);setMessage("");
        try{
          const res=await fetch("/api/profile/platform-access",{method:"POST",headers:{"content-type":"application/json"},
            body:JSON.stringify({action:request && !origin?"approve":"remove",id:request?.id,password})});
          const data=await res.json();
          if(!res.ok){setMessage(data.error?.message || "Confira seus dados.");return;}
          setRequest(undefined);
          if(data.origin){setOrigin(data.origin);setMessage("Vínculo autorizado. Volte ao painel e clique em Atualizar acesso.");}
          else {setDisabled(true);setOrigin(null);setMessage("Vínculo removido. Confira as sessões abertas acima.");}
          setOpen(false);
        }catch{setMessage("Não foi possível concluir. Tente novamente.");}finally{setBusy(false);}
      }}>
        <p>{!request || origin?"Impede novas entradas pelo painel. As sessões abertas continuam ativas.":"Autorizar "+request.account+" em "+request.origin+" a entrar neste CRM como proprietário? Só confirme se reconhecer a conta."}</p>
        <label className="grid gap-1">Senha atual do CRM<input className="rounded-lg border bg-transparent p-2" required name="password" type="password" autoComplete="current-password"/></label>
        <div className="flex flex-wrap gap-2"><Button disabled={busy}>{!request || origin?"Bloquear acesso":"Autorizar entrada"}</Button>
          <Button variant="outline" type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</Button></div>
      </form>}
      <span role="status">{message}</span>
    </div>
  </div>;
}
