"use client";
import {useState,type ReactNode} from "react";
import {Laptop,Smartphone,Monitor} from "lucide-react";
import {SessionPages} from "../ui/page-controls";
import s from "./session-list.module.css";
type Access={id:string;device:string;current:boolean;at:string};
export function SessionList({items,action,stamp}:{items:Access[];action:(item:Access)=>ReactNode;stamp:string}){
  const [index,move]=useState(1);
  const sorted=[...items].sort((a,b)=>Number(b.current)-Number(a.current));
  const pages=Math.ceil(sorted.length/4);
  const page=Math.min(index,pages);
  if(!items.length)return <p className="text-sm text-text-2">Nenhuma sessão ativa.</p>;
  return <div className={s.list}>
    <ul>{sorted.slice((page-1)*4,page*4).map(t=>{
      const Icon=/Android|iPhone|iPad|iOS/.test(t.device)?Smartphone:/Mac|Windows|Linux/.test(t.device)?Laptop:Monitor;
      return <li data-current={t.current||undefined} key={t.id}>
        <span className={s.icon}><Icon size={18}/></span>
        <div className={s.device}><strong>{t.device==="Dispositivo"?"Dispositivo não identificado":t.device}</strong>
        <time dateTime={t.at}>{stamp} · {new Date(t.at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"})}</time></div>
        {t.current?<span className={s.badge}>Sessão atual</span>:action(t)}
      </li>
    })}</ul>
    <SessionPages page={page} pages={pages} onChange={move}/>
  </div>
}
