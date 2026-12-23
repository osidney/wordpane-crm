import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import styles from "./page-controls.module.css";

/** As ações podem ser botões, links ou submits. Cursores não inventam um total. */
export function PageControls({previous,next,page,pages,children,label="Paginação"}:{
  previous:ReactNode;next:ReactNode;page?:number;pages?:number;children?:ReactNode;label?:string;
}){
  if(!previous&&!next)return null;
  return <div className={styles.container} role="group" aria-label={label}>
    <div className={styles.controls}>
      {previous || <button type="button" disabled><ChevronLeft aria-hidden/><span>Anterior</span></button>}
      {children ?? (page!=null&&<span className={styles.position} aria-live="polite" aria-atomic="true">
        <span>Página </span>{page}{pages!=null&&<> de {pages}</>}
      </span>)}
      {next || <button type="button" disabled><span>Próxima</span><ChevronRight aria-hidden/></button>}
    </div>
  </div>;
}

export function SessionPages({page,pages,onChange}:{page:number;pages:number;onChange:(p:number)=>void}){
  if(pages<=1)return null;
  return <PageControls label="Páginas de sessões" page={page} pages={pages}
    previous={<button type="button" disabled={page<=1} onClick={()=>onChange(page-1)}><ChevronLeft aria-hidden/><span>Anterior</span></button>}
    next={<button type="button" disabled={page>=pages} onClick={()=>onChange(page+1)}><span>Próxima</span><ChevronRight aria-hidden/></button>}/>;
}
