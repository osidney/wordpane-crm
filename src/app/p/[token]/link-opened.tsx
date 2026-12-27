"use client";
import { useEffect } from "react";

export function LinkOpened({token}:{token:string}) {
  useEffect(()=>{
    let timer:number | undefined;
    let sent=false;
    const onVisibility=()=>{
      window.clearTimeout(timer);
      if(document.visibilityState==="visible" && !sent) timer=window.setTimeout(()=>{
        sent=true;
        void fetch("/p/"+encodeURIComponent(token)+"/visualizar",{method:"POST",keepalive:true,credentials:"omit"}).catch(()=>{});
      },1500);
    };
    onVisibility();
    document.addEventListener("visibilitychange",onVisibility);
    return ()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",onVisibility)};
  },[token]);
  return null;
}
