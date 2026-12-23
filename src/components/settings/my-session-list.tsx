"use client";
import {SessionList} from "./session-list";
import {RevokeSession} from "./app-controls";
export function MySessionList({items,revoke}:{items:{id:string;device:string;at:string;current:boolean}[];revoke:(id:string)=>Promise<boolean>}){
  return <SessionList items={items} stamp="Atualizada" action={t=><RevokeSession id={t.id} revoke={revoke}/>}/>;
}
