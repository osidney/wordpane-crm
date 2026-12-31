"use client";
import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Plus, Video } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useData } from "@/components/prospecting/common";
import { matchesQuery } from "@/lib/search";
import { CHANNEL_LABEL } from "@/lib/channels";
import type { ConversationDto } from "@/lib/types";

const ChatAgenda = dynamic(() => import("@/components/inbox/chat-agenda").then(mod => mod.ChatAgenda));

function ChooseConversation({close}:{close:()=>void}) {
  const router = useRouter();
  const [search,setSearch]=useState("");
  const {data,error}=useData<{conversations:ConversationDto[]}>("/api/conversations");
  const matches = data?.conversations.filter(c=>!c.archived && matchesQuery(search,{text:[c.contact.name,c.accountName],phone:c.contact.phone}));
  return <CrmDialog title="Nova reunião" icon={Video} onClose={close} description="Escolha uma conversa para consultar os horários e agendar a reunião.">
    <Input data-dialog-autofocus type="search" value={search} placeholder="Buscar por nome, telefone ou conta" aria-label="Buscar conversa" onChange={e=>setSearch(e.target.value)} />
    {error ? <p role="alert" className="mt-4 text-sm text-danger-text">{error}</p> :
      !matches ? <p role="status" className="my-4 text-sm">Consultando conversas…</p> :
      !matches.length ? <p className="my-4 text-sm">Nenhuma conversa aberta para esta busca.</p> :
      <ul className="mt-3 divide-y">
        {matches.slice(0,20).map(c=><li key={c.id} className="flex flex-wrap items-center gap-2 py-3 text-sm">
          <div className="min-w-0 flex-1 break-words"><strong>{c.contact.name}</strong>
            <p className="text-xs text-text-2">{[CHANNEL_LABEL[c.channel],c.accountName,c.contact.phone].filter(Boolean).join(" · ")}</p>
          </div>
          <ChatAgenda target={{conversationId:c.id}} name={c.contact.name} group={c.group} noticeOrigin="agenda"
            uazapi={c.composer.uazapi} whatsapp={c.channel === "whatsapp"}
            shortcut={{mode:"meet",className:"inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold text-brand-text"}}
            onSent={()=>router.refresh()} onBooked={()=>router.refresh()} />
        </li>)}
        {matches.length>20 && <li className="py-3 text-sm text-text-2">Mostrando 20 de {matches.length}. Refine a busca para localizar outras conversas.</li>}
      </ul>}
  </CrmDialog>;
}

export function NewMeeting() {
  const [open,setOpen]=useState(false);
  return <>
    <Button type="button" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Plus size={17}/> Nova reunião</Button>
    {open && <ChooseConversation close={()=>setOpen(false)}/>}
  </>;
}
