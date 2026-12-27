"use client";
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {remainingSnoozes} from "@/lib/activity";

type Snoozes=Record<string,number>;
const SnoozeContext=createContext<{until:Snoozes;set:(key:string,time:number)=>void;scope:string}>({until:{},set:()=>{},scope:""});
export const useSnoozes=()=>useContext(SnoozeContext);

export function SnoozeProvider({userKey,children}:{userKey:string;children:ReactNode}) {
  const scope="wp.notices.v1:"+userKey;
  const [until,update]=useState<Snoozes>({});
  useEffect(()=>{
    function read(e?:StorageEvent){
      if(e && e.key!==scope && e.key!==null)return;
      try{update(remainingSnoozes(JSON.parse(localStorage.getItem(scope)||"{}"),Date.now()))}catch{/* Private window */}
    }
    read();
    window.addEventListener("storage",read);
    return ()=>window.removeEventListener("storage",read);
  },[scope]);
  useEffect(()=>{
    const next=Math.min(...Object.values(until));
    if(!Number.isFinite(next))return;
    const timer=window.setTimeout(()=>update(v=>remainingSnoozes(v,Date.now())),Math.min(2147483647,Math.max(0,next-Date.now())));
    return ()=>window.clearTimeout(timer);
  },[until]);
  function set(key:string,time:number){
    const next=remainingSnoozes({...until,[key]:time},Date.now());
    try{localStorage.setItem(scope,JSON.stringify(next))}catch{/* Still works for this tab */}
    update(next);
  }
  return <SnoozeContext.Provider value={{until,set,scope}}>{children}</SnoozeContext.Provider>;
}
