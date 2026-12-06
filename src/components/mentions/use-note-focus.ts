"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { mentionElementId } from "@/lib/mentions";

export function useMentionNote() {
  return useSearchParams().get("nota") ?? "";
}

export function useMentionFocus(note:string,ready:boolean) {
  const last=useRef("");
  useEffect(()=>{
    if (!note) {last.current="";return;}
    if (!ready || last.current===note) return;
    const frame=requestAnimationFrame(()=>{
      const item=document.getElementById(mentionElementId(note));
      if (!item) return;
      last.current=note;
      item.focus({preventScroll:true});
      item.scrollIntoView({block:"center"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[note,ready]);
}
