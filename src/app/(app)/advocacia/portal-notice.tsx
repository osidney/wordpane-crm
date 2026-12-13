"use client";

import { WhatsApp } from "@/components/channel-icons";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { guardarBorrador,leerBorrador } from "@/lib/borradores";

export function LegalPortalNotice({caseId,conversationId}:{caseId:string;conversationId:string}) {
  const router=useRouter();
  return <Button variant="outline" size="sm" type="button" onClick={()=>{
    const url=new URL("/portal",window.location.origin);
    url.searchParams.set("guia","legal");url.searchParams.set("caso",caseId);
    const draft="Olá! Há uma atualização do escritório no seu portal. Você pode acessar por aqui: "+url;
    const current=leerBorrador("responder",conversationId);
    guardarBorrador("responder",conversationId,[current,draft].filter(Boolean).join("\n\n").slice(0,4096));
    router.push("/inbox?conversation="+encodeURIComponent(conversationId));
  }}><WhatsApp size={15} aria-hidden/> Preparar aviso no WhatsApp</Button>;
}
