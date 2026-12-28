"use client";
import { useActionState, type ReactNode } from "react";
import { updateService } from "./actions";
import styles from "./services.module.css";

export function Change({contact, deal, op, label, children}: {
  contact:string; deal:string; op:"share"|"state"|"link"|"unlink"; label:string; children?:ReactNode;
}) {
  const [result,act,busy]=useActionState(updateService.bind(null,contact,deal),"");
  return <form action={act} className={styles.form}>
    <input type="hidden" name="op" value={op}/>{children}
    <button className={styles.outline} disabled={busy}>{busy?"Salvando…":label}</button>
    {result && <small role="status">{result}</small>}
  </form>;
}
