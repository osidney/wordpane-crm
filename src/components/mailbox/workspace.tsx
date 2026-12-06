"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Archive, ArrowLeft, CalendarPlus, Check, Inbox, Kanban, ListTodo, Mail, MailOpen, MessageCircle, Paperclip, Pencil, Plus, RefreshCw, Reply, Search, Send, Trash2, Undo2, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { guardarBorrador, leerBorrador } from "@/lib/borradores";
import { MailComposer, type MailComposerForm } from "./composer";
import { mentionElementId } from "@/lib/mentions";
import { mentionBody, MentionPicker, type MentionPerson } from "@/components/mentions/picker";
import { useMentionFocus, useMentionNote } from "@/components/mentions/use-note-focus";
import { MailMessageBody } from "./message-body";
import { mailboxFetch } from "./api";
import styles from "./mailbox.module.css";

type Box = { id:string; name:string; email:string; canSend:boolean; syncedAt:string|null; error:string|null };
type Row = {id:string;subject:string;unread:boolean;updatedAt:string;account:string;preview:string;sender:string;canTrash:boolean};
type Message = {id:string;subject:string;sender:string;createdAt:string;body:string;hasHtml:boolean;outgoing:boolean;state:string;error:string|null;
  recipients:{to:string[];cc:string[];bcc?:string[]}; attachments:{name:string;index:number}[];due:string|null};
type Viewer = {notes:{id:string;name:string|null;body:string;createdAt:string}[];bookings:{id:string;title:string;date:string}[];thread:{id:string;mailbox:string;unread:boolean;archived:boolean;subject:string;leadId:string|null;assigneeId:string|null}; messages:Message[];
  contact:{id:string;name:string;phone:string|null}|null;conversationId:string|null;assignees:{id:string;name:string}[]};
type Stages = {stages:{id:string;name:string;kind:string;funnelId:string}[];funnels:{id:string;name:string}[]};
export type MailboxFeatures = { write:boolean; task:boolean; contacts:boolean; pipeline:boolean; agenda:boolean; settings:boolean };
const folders = [
  ["inbox","Entrada",Inbox],["unread","Não lidos",Mail],["sent","Enviados",Send],
  ["draft","Rascunhos",Pencil],["scheduled","Agendados",CalendarPlus],["archived","Arquivados",Archive],["trash","Lixeira",Trash2],
] as const;
const states:Record<string,string> = {received:"Recebido",draft:"Rascunho",queued:"Na fila",sending:"Enviando",sent:"Aceito pelo SMTP",failed:"Falhou",uncertain:"Envio a confirmar",cancelled:"Cancelado"};
const date = (when:string) => new Date(when).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

export function MailboxWorkspace({ features, initialThread, initialRecipient, initialMessage, prospect }:{
  features:MailboxFeatures; initialThread?:string; initialRecipient?:string; initialMessage?:string; prospect?:string;
}) {
  const router = useRouter();
  const [data,setData] = useState<{boxes:Box[];threads:Row[]}>({boxes:[],threads:[]});
  const [box,setBox] = useState("");
  const [view,setView] = useState("inbox");
  const trash = view === "trash";
  const reader = useRef<HTMLDivElement>(null);
  const [thread,setThread] = useState(initialThread || "");
  const [detail,setDetail] = useState<Viewer|null>(null);
  const [q,setQ] = useState("");
  const [page,setPage] = useState(1);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState<MailComposerForm|null>(null);
  const [note,setNote] = useState("");
  const [notePeople,setNotePeople] = useState<MentionPerson[]>([]);
  const targetNote=useMentionNote();
  useMentionFocus(targetNote,Boolean(detail?.notes.some(note=>note.id===targetNote)));
  const noteBody=mentionBody(note,notePeople);
  const [meeting,setMeeting] = useState<{message:Message;id:string}|null>(null);
  const [relating,setRelating] = useState(false);
  const [selectedText,setSelectedText] = useState("");
  const [reload,setReload] = useState(0);
  const [selected,setSelected] = useState<string[]>([]);
  const [listKey,setListKey] = useState("");
  const bulkDialog = useRef<HTMLDialogElement>(null);
  const pageCheckbox = useRef<HTMLInputElement>(null);
  const listParams = new URLSearchParams({box,view,q,page:String(page),...(prospect?{prospect}:{})}).toString();
  const selectionEnabled = features.write && view === "inbox" && listKey === listParams;
  const pageIds = data.threads.slice(0,30).filter(row=>row.canTrash).map(row=>row.id);
  const checkedIds = pageIds.filter(id=>selected.includes(id));
  const allChecked = pageIds.length > 0 && checkedIds.length === pageIds.length;

  useEffect(()=>{
    if (pageCheckbox.current) pageCheckbox.current.indeterminate = checkedIds.length > 0 && !allChecked;
  },[checkedIds.length,allChecked]);
  const openedRecipient = useRef(false);
  const openedMessage = useRef<string | undefined>(undefined);
  const canSend = data.boxes.some(b=>b.canSend);
  const loadList = useCallback(async () => mailboxFetch<{boxes:Box[];threads:Row[]}>("/api/mailbox?" + listParams),[listParams]);

  useEffect(()=>{
    let current = true;
    async function update() {
      try { const list = await loadList(); if(current) {setData(list);setListKey(listParams);setLoading(false);} }
      catch(error) {if(current){setError((error as Error).message);setLoading(false);}}
    }
    const wait=setTimeout(()=>void update(),200);
    const refresh=setInterval(()=>void update(),12000);
    return ()=>{current=false;clearTimeout(wait);clearInterval(refresh);};
  },[loadList,listParams,reload]);

  useEffect(()=>{
    if (!thread) return;
    let current=true;
    async function update() {
      try { const result = await mailboxFetch<Viewer>("/api/mailbox?" + new URLSearchParams({thread,...(trash ? {view:"trash"} : {}),...(targetNote ? {nota:targetNote} : {})}));
        if(current) setDetail(result);
      } catch(error) {if(current){setDetail(null);setError((error as Error).message);}}
    }
    void update();
    const refresh=setInterval(()=>void update(),12000);
    return ()=>{current=false;clearInterval(refresh);};
  },[thread,reload,trash,targetNote]);

  useEffect(()=>{
    if (!initialMessage || openedMessage.current === initialMessage || !detail?.messages.some(m=>m.id===initialMessage)) return;
    const message = document.getElementById("mail-"+initialMessage);
    if (!message) return;
    openedMessage.current = initialMessage;
    message.scrollIntoView({block:"nearest"});
  },[detail,initialMessage]);

  useEffect(()=>{
    if (!initialRecipient || !canSend || openedRecipient.current) return;
    openedRecipient.current = true;
    setForm({kind:"new",id:crypto.randomUUID(),mailbox:data.boxes.find(b=>b.canSend)!.id,prospect,subject:"",body:"",to:initialRecipient,cc:"",bcc:"",due:""});
  },[initialRecipient,canSend,data.boxes,prospect]);

  function select(id:string) {
    if (reader.current) reader.current.scrollTop = 0;
    setDetail(null);setThread(id);setSelectedText("");setNote("");setNotePeople([]);setRelating(false);setError("");
    const url = id ? "/emails?thread="+encodeURIComponent(id) : "/emails";
    window.history.replaceState(null,"",url);
    if (id && features.write && !trash) void mailboxFetch("/api/mailbox",{action:"thread",thread:id,unread:false}).then(()=>setReload(n=>n+1)).catch(()=>{});
  }
  async function action(body:unknown, message?:string) {
    setBusy(true);setError("");setNotice("");
    try {
      await mailboxFetch("/api/mailbox",body);
      if (message) setNotice(message);
      setReload(n=>n+1);
      return true;
    } catch(error) {setError((error as Error).message);return false;}
    finally {setBusy(false);}
  }
  async function moveMessage(id:string) {
    const moved = await action({action:"trash",id,trash:!trash},
      trash ? "E-mail restaurado." : "E-mail movido para a lixeira do CRM.");
    if (moved && detail?.messages.length === 1) select("");
  }

  function toggleRow(id:string) {
    setSelected(current=>current.includes(id) ? current.filter(item=>item!==id) : [...current,id]);
  }

  async function moveInboxSelection(selection:string[] | "all") {
    setBusy(true);setError("");setNotice("");
    try {
      const {moved} = await mailboxFetch<{moved:number}>("/api/mailbox",{
        action:"trash_inbox",box,q,...(prospect?{prospect}:{}),selection,
      });
      bulkDialog.current?.close();
      setSelected([]);
      setPage(1);
      if (selection === "all" || selection.includes(thread)) select("");
      setReload(n=>n+1);
      setNotice(moved > 0
        ? moved + (moved === 1 ? " conversa movida para a lixeira." : " conversas movidas para a lixeira.")
        : "Nenhuma conversa disponível para mover.");
    } catch (error) {
      bulkDialog.current?.close();
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function compose(mode:MailComposerForm["kind"],message?:Message) {
    const reply = mode==="reply" || mode==="all";
    const mailbox = message ? detail?.thread.mailbox : data.boxes.find(b=>b.id===box&&b.canSend)?.id || data.boxes.find(b=>b.canSend)?.id;
    if (!mailbox || !data.boxes.some(b=>b.id===mailbox&&b.canSend)) return;
    const own = data.boxes.find(b=>b.id===mailbox)?.email.toLowerCase();
    const target = message?.outgoing ? message.recipients.to[0] : message?.sender;
    const subject = message ? (reply ? (/^re:/i.test(message.subject) ? message.subject : "Re: "+message.subject) : mode==="forward" ? "Enc: "+message.subject : message.subject) : "";
    const others = mode==="all" ? [...new Set([...(message?.recipients.to ?? []),...(message?.recipients.cc ?? [])])]
      .filter(email=>email.toLowerCase()!==own && email!==target).join(", ") : "";
    setForm({kind:mode,id:mode==="draft" && message ? message.id : crypto.randomUUID(),mailbox,reply:reply ? message?.id : undefined,subject,
      body:mode==="forward" && message ? "\n\n--- Mensagem encaminhada ---\nDe: "+message.sender+"\n"+message.body : mode==="draft" ? message?.body || "" : "",
      to:mode==="draft" ? message?.recipients.to.join(", ") || "" : reply ? target || "" : "",
      cc:mode==="draft" ? message?.recipients.cc.join(", ") || "" : others,bcc:mode==="draft" ? message?.recipients.bcc?.join(", ") || "" : "",
      due:""});
  }
  function task(message:Message) {
    const query=new URLSearchParams({nova:"1",tipo:"nativeMail",origem:message.id,titulo:message.subject});
    if (selectedText) try {sessionStorage.setItem("crm:task-message-draft",JSON.stringify({id:message.id,text:selectedText.slice(0,16000)}));} catch {}
    router.push("/tarefas?"+query);
  }
  function whatsapp(message:Message) {
    if(!detail?.conversationId) return;
    const text = (selectedText || message.body).slice(0,3900);
    const previous = leerBorrador("responder",detail.conversationId);
    guardarBorrador("responder",detail.conversationId,[previous,"Sobre seu e-mail «"+message.subject+"»:\n"+text].filter(Boolean).join("\n\n").slice(0,4096));
    router.push("/inbox?conversation="+encodeURIComponent(detail.conversationId));
  }
  const activeBox = data.boxes.find(b=>b.id===detail?.thread.mailbox);
  return <section className={styles.workspace}>
    <header className={styles.hero}>
      <div className={styles.heroTitle}><span className={styles.heroIcon}><Mail size={24}/></span><div><h1>Caixa de e-mail</h1><p className={styles.muted}>{data.boxes.length} {data.boxes.length===1 ? "conta conectada" : "contas conectadas"}</p></div></div>
      <div className={styles.actions}>
        {features.settings && <Link className={buttonVariants({variant:"outline",size:"sm"})} href="/settings/modules/mailbox">Gerenciar contas</Link>}
        {features.write && <Button size="sm" variant="outline" disabled={busy||!data.boxes.length} onClick={()=>void action({action:"sync"},"Sincronização solicitada.")}><RefreshCw size={15}/> Sincronizar</Button>}
        {canSend && <Button size="sm" onClick={()=>compose("new")}><Plus size={16}/> Novo e-mail</Button>}
      </div>
    </header>
    {error && <div className="rounded-xl border p-3" role="alert">{error}</div>}
    {notice && <div className="rounded-xl border p-3" role="status">{notice}</div>}
    <div className={styles.layout} data-open={!!thread}>
      <nav className={styles.nav} aria-label="Pastas e contas">
        <label className={styles.field}>Conta<select value={box} onChange={e=>{setBox(e.target.value);setSelected([]);setPage(1);select("");}}>
          <option value="">Todas as contas</option>{data.boxes.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </label>
        {folders.map(([id,label,Icon])=><button key={id} aria-current={view===id} onClick={()=>{setView(id);setSelected([]);setPage(1);select("");}}><Icon size={17}/>{label}</button>)}
        {data.boxes.filter(b=>b.error&&(!box||b.id===box)).map(b=><p className="mt-3 text-xs" key={b.id}>{b.name} · {b.error}</p>)}
      </nav>
      <div className={styles.listing} role="region" aria-label="Lista de e-mails" tabIndex={0}>
        <div className={styles.listHeader}><label className={styles.field}><span className={styles.identity}><span>Buscar e-mails</span><Search size={15}/></span>
          <input value={q} onChange={e=>{setQ(e.target.value);setSelected([]);setPage(1);}} placeholder="Assunto, remetente ou mensagem" maxLength={160}/></label></div>
        {!data.threads.length && <div className={styles.empty}><Inbox size={24}/><p>{loading ? "Carregando e-mails…" : data.boxes.length ? "Nenhum e-mail nesta lista." : "Nenhuma conta disponível."}</p></div>}
        {selectionEnabled && pageIds.length > 0 && (
          <div className={styles.selectionBar}>
            <label>
              <input ref={pageCheckbox} type="checkbox" checked={allChecked} disabled={busy}
                onChange={()=>setSelected(allChecked ? [] : pageIds)} />
              Selecionar página
            </label>
            {checkedIds.length > 0 && <>
              <span aria-live="polite" className={styles.muted}>
                {checkedIds.length} {checkedIds.length === 1 ? "conversa selecionada" : "conversas selecionadas"}
              </span>
              <Button size="sm" variant="outline" disabled={busy} onClick={()=>void moveInboxSelection(checkedIds)}>
                <Trash2 size={15} aria-hidden /> Mover selecionadas
              </Button>
            </>}
            {allChecked && (page>1 || data.threads.length>30) &&
              <Button size="sm" variant="ghost" disabled={busy} onClick={()=>bulkDialog.current?.showModal()}>Mover todos os resultados</Button>}
          </div>
        )}
        {data.threads.slice(0,30).map(row=>(
          <div className={styles.rowItem} data-selected={selectionEnabled && checkedIds.includes(row.id)} key={row.id}>
            {selectionEnabled && row.canTrash && (
              <input type="checkbox" aria-label={"Selecionar " + row.subject} disabled={busy}
                checked={checkedIds.includes(row.id)} onChange={()=>toggleRow(row.id)} />
            )}
            <button type="button" className={styles.row} onClick={()=>select(row.id)} aria-current={thread===row.id}>
              <span className={styles.identity}><span className={styles.muted}>{row.sender || row.account}</span><time className={styles.muted}>{date(row.updatedAt)}</time></span>
              <strong>{row.unread ? "● " : ""}{row.subject}</strong><p className={styles.muted}>{row.preview}</p>
            </button>
          </div>
        ))}
        {(page>1||data.threads.length>30) && <div className="flex justify-between gap-2 p-3">
          <Button variant="outline" size="sm" disabled={busy||page===1} onClick={()=>{setSelected([]);setPage(n=>n-1);}}>Anterior</Button>
          <Button variant="outline" size="sm" disabled={busy||data.threads.length<=30} onClick={()=>{setSelected([]);setPage(n=>n+1);}}>Próxima</Button>
        </div>}
      </div>
      <div ref={reader} className={styles.reading} role="region" aria-label="Leitura da conversa" tabIndex={0}>
        {thread && <Button className="mb-3 md:hidden" variant="outline" size="sm" onClick={()=>select("")}><ArrowLeft size={15}/> Voltar à lista</Button>}
        {!detail && <div className={styles.empty}><MailOpen size={30}/><p>{thread ? "Abrindo conversa…" : "Selecione um e-mail para ler a conversa."}</p></div>}
        {detail && <>
          <header className={styles.threadHeader}>
            <p className={styles.muted}>{activeBox?.name}</p><h2 className="my-2 text-xl font-semibold break-words">{detail.thread.subject}</h2>
            <div className={styles.actions}>
              {features.write && !trash && <Button size="sm" variant="outline" disabled={busy} onClick={()=>void action({action:"thread",thread,archived:!detail.thread.archived})}><Archive size={15}/>{detail.thread.archived ? "Restaurar" : "Arquivar"}</Button>}
              {features.write && !trash && !detail.thread.unread && <Button size="sm" variant="outline" disabled={busy} onClick={()=>void action({action:"thread",thread,unread:true})}><Mail size={15}/> Marcar como não lido</Button>}
              {features.contacts && features.write && <Button size="sm" variant="outline" onClick={()=>setRelating(v=>!v)}><Kanban size={15}/> {detail.contact ? "Editar vínculo" : "Vincular contato"}</Button>}
              {detail.contact && <Link className={buttonVariants({size:"sm",variant:"outline"})} href={"/contacts?contato="+detail.contact.id}>{detail.contact.name}</Link>}
              {detail.thread.leadId && <Link className={buttonVariants({size:"sm",variant:"outline"})} href={"/pipeline?oferta="+detail.thread.leadId}>Ver negociação</Link>}
              {features.agenda && <Link className={buttonVariants({size:"sm",variant:"outline"})} href="/agenda"><CalendarPlus size={15}/> Abrir agenda</Link>}
            </div>
            {features.write && detail.assignees.length>0 && <label className="mt-3 flex flex-wrap items-center gap-2 text-sm">Responsável<select className="!w-auto" value={detail.thread.assigneeId||""} disabled={busy}
              onChange={e=>void action({action:"thread",thread,assignee:e.target.value||null})}>
              <option value="">Sem responsável</option>{detail.assignees.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>}
            {detail.bookings.length>0 && <div className="mt-3 flex flex-wrap gap-2">{detail.bookings.map(item=><Link className={buttonVariants({size:"sm",variant:"outline"})} key={item.id}
              href={"/bookings?fecha="+encodeURIComponent(String(item.date).slice(0,10))}><CalendarPlus size={15}/>{item.title} · {date(item.date)}</Link>)}</div>}
            {relating && <ContactLink features={features} thread={thread} onSave={async input=>{if(await action(input,"Vínculo salvo.")) setRelating(false);}}/>}
          </header>
          {detail.messages.map(message=><article id={"mail-"+message.id} className={styles.card} key={message.id}>
            <header className={styles.identity}><strong className="break-all">{message.sender || "Remetente indisponível"}</strong><span className={styles.status}>{states[message.state]}</span></header>
            <p className={styles.muted}>{date(message.createdAt)}{message.recipients.to.length ? " · Para "+message.recipients.to.join(", ") : ""}</p>
            {message.state==="queued"&&message.due&&<p className={styles.muted}>Agendado para {date(message.due)}</p>}
            <MailMessageBody id={message.id} text={message.body} hasHtml={message.hasHtml} onSelect={setSelectedText} />
            {message.error&&<p role="alert" className="mb-3 text-sm">{message.error}</p>}
            {message.attachments.length>0&&<div className={styles.actions}>{message.attachments.map(file=><a key={file.index} className={buttonVariants({size:"sm",variant:"outline"})} href={"/api/mailbox?file="+message.id+"&index="+file.index}><Paperclip size={15}/>{file.name}</a>)}</div>}
            <footer className={styles.actions+" mt-3"}>
              {features.write && ["received","sent","failed"].includes(message.state) &&
                <Button size="sm" variant="outline" disabled={busy} onClick={()=>void moveMessage(message.id)}>
                  {trash ? <Undo2 size={15} aria-hidden /> : <Trash2 size={15} aria-hidden />}
                  {trash ? "Restaurar e-mail" : "Mover para a lixeira"}
                </Button>}
              {activeBox?.canSend && !trash && ["sent","received"].includes(message.state) && <>
                <Button size="sm" variant="outline" onClick={()=>compose("reply",message)}><Reply size={15}/> Responder</Button>
                <Button size="sm" variant="ghost" onClick={()=>compose("all",message)}>Responder a todos</Button>
                <Button size="sm" variant="ghost" onClick={()=>compose("forward",message)}>Encaminhar</Button></>}
              {activeBox?.canSend&&message.state==="draft"&&<Button size="sm" variant="outline" onClick={()=>compose("draft",message)}>Editar rascunho</Button>}
              {features.write&&["draft","queued"].includes(message.state)&&<Button size="sm" variant="ghost" onClick={()=>void action({action:"cancel",id:message.id},"Mensagem retirada da fila.")}>Descartar</Button>}
              {!trash&&features.agenda&&activeBox?.canSend&&message.state==="received"&&message.sender&&<Button size="sm" variant="outline" onClick={()=>setMeeting({message,id:crypto.randomUUID()})}><CalendarPlus size={15}/> Agendar reunião</Button>}
              {!trash&&features.task&&["received","sent"].includes(message.state)&&<Button size="sm" variant="outline" onClick={()=>task(message)}><ListTodo size={15}/> Criar tarefa</Button>}
              {!trash&&detail.conversationId&&["received","sent"].includes(message.state)&&<Button size="sm" variant="outline" onClick={()=>whatsapp(message)}><MessageCircle size={15}/> Preparar WhatsApp</Button>}
            </footer>
          </article>)}
          {(detail.notes.length>0||activeBox?.canSend)&&<section className={styles.card}>
            <h3 className="mb-2 font-semibold">Notas internas</h3>
            {detail.notes.map(item=><div className="mb-3 rounded-xl border p-3" key={item.id} id={mentionElementId(item.id)} tabIndex={-1}>
              <p className={styles.muted}>{item.name||"Equipe"} · {date(item.createdAt)}</p><p className="whitespace-pre-wrap break-words">{item.body}</p></div>)}
            {activeBox?.canSend&&<form className="grid gap-2" onSubmit={async event=>{event.preventDefault();
              if(await action({action:"note",thread,body:noteBody,mentions:notePeople.map(person=>person.id)},"Nota adicionada.")){setNote("");setNotePeople([]);}}}>
              <label className={styles.field}>Adicionar nota<textarea rows={2} value={note} onChange={e=>setNote(e.target.value)} maxLength={10000}/></label>
              <MentionPicker kind="mail" record={thread} text={note} onText={setNote}
                people={notePeople} onPeople={setNotePeople} disabled={busy} />
              {noteBody.length>10000 && <p className="text-xs text-destructive">Reduza a nota para incluir as menções.</p>}
              <Button type="submit" size="sm" variant="outline" className="justify-self-start" disabled={busy||!note.trim()||noteBody.length>10000}>Salvar nota</Button>
            </form>}
          </section>}
        </>}
      </div>
    </div>
    <dialog ref={bulkDialog} className={styles.compose} aria-labelledby="mailbox-bulk-trash-title"
      onCancel={event=>{if(busy) event.preventDefault();}}>
        <h2 id="mailbox-bulk-trash-title" className="text-lg font-semibold">Mover todos os resultados para a lixeira?</h2>
        <p className="my-3 text-sm text-text-2">
          Serão movidas as mensagens de todas as conversas da Entrada que correspondem à conta e à busca atuais, incluindo as outras páginas. Você pode restaurá-las na Lixeira.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={busy} onClick={()=>bulkDialog.current?.close()}>Cancelar</Button>
          <Button disabled={busy} onClick={()=>void moveInboxSelection("all")}><Trash2 size={15} aria-hidden /> Mover todos</Button>
        </div>
    </dialog>
    {meeting&&activeBox&&<MeetingDraft id={meeting.id} message={meeting.message} close={()=>setMeeting(null)} saved={text=>{
      setForm({kind:"reply",id:crypto.randomUUID(),mailbox:activeBox.id,reply:meeting.message.id,subject:"Convite · "+meeting.message.subject,
        body:text,to:meeting.message.sender,cc:"",bcc:"",due:""});
      setMeeting(null);setReload(n=>n+1);
    }}/>}
    {form&&<MailComposer initial={form} boxes={data.boxes.filter(b=>b.canSend)} close={()=>setForm(null)} saved={message=>{setForm(null);setNotice(message);setReload(n=>n+1);}}/>}
  </section>;
}

function ContactLink({features,thread,onSave}:{features:MailboxFeatures;thread:string;onSave:(input:unknown)=>Promise<void>}) {
  const [newName,setNewName]=useState("");
  const [query,setQuery]=useState("");
  const [contacts,setContacts]=useState<{id:string;name:string;phone:string|null}[]>([]);
  const [contact,setContact]=useState("");
  const [stage,setStage]=useState("");
  const [options,setOptions]=useState<Stages>({stages:[],funnels:[]});
  const [error,setError]=useState("");
  useEffect(()=>{
    let current=true;
    const timer=setTimeout(()=>{void mailboxFetch<{contacts:typeof contacts}>("/api/contacts?page=1&q="+encodeURIComponent(query))
      .then(result=>{if(current)setContacts(result.contacts);}).catch(error=>{if(current)setError(error.message);});},220);
    return ()=>{current=false;clearTimeout(timer);};
  },[query]);
  useEffect(()=>{
    if(features.pipeline) void mailboxFetch<Stages>("/api/pipeline/stages?include=funnels").then(setOptions).catch(error=>setError(error.message));
  },[features.pipeline]);
  return <section className={styles.card+" mt-3"}>
    <form className="grid gap-2" onSubmit={e=>{e.preventDefault();void onSave({action:"contact",thread,contact,...(stage?{stage}:{})});}}>
    <label className={styles.field}>Buscar cliente<input placeholder="Nome ou telefone" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <label className={styles.field}>Contato<select value={contact} required onChange={e=>setContact(e.target.value)}><option value="">Selecione um contato</option>
      {contacts.map(c=><option key={c.id} value={c.id}>{c.name}{c.phone?" · "+c.phone:""}</option>)}</select></label>
    {features.pipeline&&<label className={styles.field}>Funil e etapa da negociação<select value={stage} onChange={e=>setStage(e.target.value)}>
      <option value="">Vincular apenas ao contato</option>{options.funnels.map(f=><optgroup key={f.id} label={f.name}>{options.stages.filter(s=>s.kind==="open"&&s.funnelId===f.id).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup>)}
    </select></label>}
    {error&&<p role="alert">{error}</p>}<Button type="submit" disabled={!contact} className="justify-self-start"><Check size={15}/> {stage?"Vincular negociação":"Vincular contato"}</Button>
    </form>
    <details className="mt-3 rounded-lg border p-3"><summary className="cursor-pointer text-sm">Cadastrar remetente</summary>
      <form className="mt-2 grid gap-2" onSubmit={e=>{e.preventDefault();void onSave({action:"new_contact",thread,name:newName});}}>
        <label className={styles.field}>Nome do contato<input value={newName} onChange={e=>setNewName(e.target.value)} required maxLength={120}/></label>
        <Button variant="outline" size="sm" type="submit" className="justify-self-start">Cadastrar e vincular</Button>
      </form>
    </details>
  </section>;
}

function MeetingDraft({id,message,close,saved}:{id:string;message:Message;close:()=>void;saved:(text:string)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");
    const data=new FormData(event.currentTarget);
    try {
      const result=await mailboxFetch<{invitation:string}>("/api/mailbox",{action:"meeting",id,message:message.id,
        title:data.get("title"),day:data.get("day"),time:data.get("time")});
      saved(result.invitation);
    } catch(error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.compose} onCancel={close} aria-labelledby="email-meeting-title">
    <header className={styles.identity}><h2 className="text-lg font-semibold" id="email-meeting-title">Agendar reunião</h2>
      <Button variant="ghost" aria-label="Fechar" onClick={close}><X size={18}/></Button></header>
    <form className="mt-3 grid gap-3" onSubmit={submit}>
      <label className={styles.field}>Título<input name="title" required defaultValue={message.subject.slice(0,150)} maxLength={150}/></label>
      <p className={styles.muted}>A data e o horário seguem o fuso da agenda do CRM.</p>
      <div className="grid gap-3 sm:grid-cols-2"><label className={styles.field}>Data<input type="date" name="day" required/></label>
      <label className={styles.field}>Horário<input type="time" name="time" required/></label></div>
      {error&&<p role="alert">{error}</p>}
      <Button disabled={busy} type="submit" className="justify-self-start"><CalendarPlus size={16}/> Reservar e revisar convite</Button>
    </form>
  </dialog>;
}
