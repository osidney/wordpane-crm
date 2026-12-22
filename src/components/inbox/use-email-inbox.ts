"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { InboxAccount, InboxEmail, InboxPage, ZernioThread } from "@/lib/zernio-inbox";

type Mailbox = { rows: InboxEmail[]; expanded?: boolean; next: string | null; error?: string };
export function useEmailInbox(accounts: InboxAccount[]) {
  const [boxes, setBoxes] = useState<Record<string,Mailbox>>({});
  const dismissed = useRef(new Map<string, number>());
  const remove = (email: InboxEmail, dismissedAt: string) => {
    dismissed.current.set(email.key, Date.parse(dismissedAt));
    setBoxes(prev => {
      const box = prev[email.account.accountId];
      if (!box) return prev;
      return {...prev, [email.account.accountId]: {...box, rows: box.rows.filter(row => row.key !== email.key)}};
    });
  };
  const setArchived = (email:InboxEmail, archived:boolean) => {
    setBoxes(prev=>{
      const box=prev[email.account.accountId];
      if(!box)return prev;
      return {...prev,[email.account.accountId]:{...box,rows:box.rows.map(t=>t.key===email.key?{...t,archived}:t)}};
    });
  };
  const busy = useRef(new Set<string>());
  const load = useCallback(async (account:InboxAccount, cursor?:string) => {
    if(busy.current.has(account.accountId)) return;
    busy.current.add(account.accountId);
    try {
      const params = new URLSearchParams({accountId:account.accountId});
      if(cursor) params.set("cursor",cursor);
      const res=await fetch("/api/zernio/inbox?"+params,{cache:"no-store"});
      const data=await res.json();
      if(!res.ok) throw new Error(data.error?.message || "Falha ao sincronizar conversas.");
      const page=data as InboxPage<ZernioThread> & { removed?: string[] };
      const fresh=page.items.map(t=>({...t,account,key:JSON.stringify([account.accountId,t.id])}));
      setBoxes(prev=>{
        const old=prev[account.accountId];
        const rows=cursor ? [...(old?.rows ?? []),...fresh] : [...fresh,...(old?.expanded ? old.rows : [])];
        const unique=new Map<string,InboxEmail>();
        const removed = new Set(page.removed);
        for (const row of rows) {
          const cutoff = dismissed.current.get(row.key);
          if (removed.has(row.id) || (cutoff !== undefined && !(Date.parse(row.time ?? "") > cutoff))) continue;
          if (!unique.has(row.key)) unique.set(row.key, !cursor && row.archived && !fresh.some(t=>t.key===row.key) ? {...row,archived:false} : row);
        }
        return {...prev,[account.accountId]:{rows:[...unique.values()],expanded:Boolean(cursor || old?.expanded),next:cursor || !old?.expanded ? page.next : old.next}};
      });
    } catch(e) {
      setBoxes(prev=>({...prev,[account.accountId]:{rows:[],next:null,...prev[account.accountId],error:e instanceof Error?e.message:"Falha ao consultar conversas."}}));
    } finally {busy.current.delete(account.accountId)}
  },[]);
  const refresh=useCallback(()=>{for(const a of accounts) void load(a)},[accounts,load]);
  useEffect(()=>{
    refresh();
    const poll=()=>{if(document.visibilityState==="visible")refresh()};
    const timer=setInterval(poll,45000);window.addEventListener("focus",poll);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",poll)};
  },[refresh]);
  return { rows:Object.values(boxes).flatMap(b=>b.rows),boxes,load,refresh,remove,setArchived};
}
