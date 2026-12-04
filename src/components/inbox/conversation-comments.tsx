"use client";
import { useState } from "react";
import { LockKeyhole, MessagesSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NOTA_MAX, type NotaDto } from "@/lib/notas";
import { initials } from "@/lib/utils";
import styles from "./conversation-detail.module.css";

export function ConversationComments({ comments, onSave }: {
  comments: NotaDto[];
  onSave: (text: string) => Promise<string | null>;
}) {
  const [draft,setDraft] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  async function save(e:React.FormEvent) {
    e.preventDefault();
    if (busy || !draft.trim()) return;
    setBusy(true);
    setError("");
    try {
      const issue = await onSave(draft.trim());
      if (issue) setError(issue); else setDraft("");
    } catch {setError("Não foi possível adicionar o comentário. Tente novamente.");}
    finally {setBusy(false);}
  }
  return <>
    <section>
      <form onSubmit={save} className={styles.composer}>
        <label htmlFor="conversation-comment" className={styles.title}><LockKeyhole size={16}/>Comentário interno</label>
        <textarea id="conversation-comment" value={draft} maxLength={NOTA_MAX} disabled={busy} rows={3} placeholder="O que a equipe precisa saber?" onChange={e=>setDraft(e.target.value)}/>
        <small>Visível somente para a equipe.</small>
        {error && <p role="alert">{error}</p>}
        <Button size="sm" type="submit" disabled={busy || !draft.trim()}>{busy?"Salvando…":"Adicionar comentário"}</Button>
      </form>
    </section>
    <section aria-label="Histórico de comentários">
      <h4 className={styles.title}><MessagesSquare size={16}/>Histórico de comentários <small>{comments.length}</small></h4>
      {comments.length ? <ol className={styles.history}>{[...comments].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(note=>{
        const name=note.autor?.nombre || "Usuário removido";
        return <li key={note.id}><span aria-hidden className={styles.avatar}>{initials(name)}</span><div>
          <strong>{name}</strong><time dateTime={note.createdAt}>{new Date(note.createdAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</time><p>{note.texto}</p>
        </div></li>;
      })}</ol> : <p className={styles.hint}>Os comentários internos desta conversa aparecem aqui.</p>}
    </section>
  </>;
}
