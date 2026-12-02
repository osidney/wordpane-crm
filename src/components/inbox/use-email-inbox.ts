"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { InboxAccount, InboxEmail, InboxPage, ZernioThread } from "@/lib/zernio-inbox";

type Mailbox = { rows: InboxEmail[]; expanded?: boolean; next: string | null; error?: string };
export function useEmailInbox(accounts: InboxAccount[]) {
  const [boxes, setBoxes] = useState<Record<string,Mailbox>>({});
  const busy = useRef(new Set<string>());
  const load = useCallback(async (account:InboxAccount, cursor?:string) => {
    if(busy.current.has(account.accountId)) return;
    busy.current.add(account.accountId);
    try {
      const params = new URLSearchParams({accountId:account.accountId});
      if(cursor) params.set("cursor",cursor);
      const res=await fetch("/api/zernio/inbox?"+params,{cache:"no-store"});
      const data=await res.json();
      if(!res.ok) throw new Error(data.error?.message || "Falha ao sincronizar e-mails.");
      const page=data as InboxPage<ZernioThread>;
      const fresh=page.items.map(t=>({...t,account,key:JSON.stringify([account.accountId,t.id])}));
      setBoxes(prev=>{
        const old=prev[account.accountId];
        const rows=cursor ? [...(old?.rows ?? []),...fresh] : [...fresh,...(old?.expanded ? old.rows : [])];
        const unique=new Map<string,InboxEmail>();
        for(const row of rows) if(!unique.has(row.key)) unique.set(row.key,row);
        return {...prev,[account.accountId]:{rows:[...unique.values()],expanded:Boolean(cursor || old?.expanded),next:cursor || !old?.expanded ? page.next : old.next}};
      });
    } catch(e) {
      setBoxes(prev=>({...prev,[account.accountId]:{rows:[],next:null,...prev[account.accountId],error:e instanceof Error?e.message:"Falha ao consultar e-mails."}}));
    } finally {busy.current.delete(account.accountId)}
  },[]);
  const refresh=useCallback(()=>{for(const a of accounts) void load(a)},[accounts,load]);
  useEffect(()=>{
    refresh();
    const poll=()=>{if(document.visibilityState==="visible")refresh()};
    const timer=setInterval(poll,45000);window.addEventListener("focus",poll);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",poll)};
  },[refresh]);
  return { rows:Object.values(boxes).flatMap(b=>b.rows),boxes,load,refresh};
}
