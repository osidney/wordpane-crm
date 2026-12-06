"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Archive, ArrowLeft, CalendarPlus, Check, Inbox, Kanban, ListTodo, Mail, MailOpen, MessageCircle, Paperclip, Pencil, Plus, RefreshCw, Reply, Search, Send, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { guardarBorrador, leerBorrador } from "@/lib/borradores";
import { attachmentLimit, type MailAttachment } from "@/lib/mailbox";
import { mailboxFetch } from "./api";
import styles from "./mailbox.module.css";

type Box = { id:string; name:string; email:string; canSend:boolean; syncedAt:string|null; error:string|null };
type Row = {id:string;subject:string;unread:boolean;updatedAt:string;account:string;preview:string;sender:string};
type Message = {id:string;subject:string;sender:string;createdAt:string;body:string;outgoing:boolean;state:string;error:string|null;
  recipients:{to:string[];cc:string[];bcc?:string[]}; attachments:{name:string;index:number}[];due:string|null};
type Viewer = {notes:{id:string;name:string|null;body:string;createdAt:string}[];bookings:{id:string;title:string;date:string}[];thread:{id:string;mailbox:string;unread:boolean;archived:boolean;subject:string;leadId:string|null;assigneeId:string|null}; messages:Message[];
  contact:{id:string;name:string;phone:string|null}|null;conversationId:string|null;assignees:{id:string;name:string}[]};
type Form = {id:string;mailbox:string;reply?:string;prospect?:string;subject:string;body:string;to:string;cc:string;bcc:string;due:string;attachments:MailAttachment[]};
type Stages = {stages:{id:string;name:string;kind:string;funnelId:string}[];funnels:{id:string;name:string}[]};
export type MailboxFeatures = { write:boolean; task:boolean; contacts:boolean; pipeline:boolean; agenda:boolean; settings:boolean };
const folders = [
  ["inbox","Entrada",Inbox],["unread","Não lidos",Mail],["sent","Enviados",Send],
  ["draft","Rascunhos",Pencil],["scheduled","Agendados",CalendarPlus],["archived","Arquivados",Archive],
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
  const [thread,setThread] = useState(initialThread || "");
  const [detail,setDetail] = useState<Viewer|null>(null);
  const [q,setQ] = useState("");
  const [page,setPage] = useState(1);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [form,setForm] = useState<Form|null>(null);
  const [note,setNote] = useState("");
  const [meeting,setMeeting] = useState<{message:Message;id:string}|null>(null);
  const [relating,setRelating] = useState(false);
  const [selectedText,setSelectedText] = useState("");
  const [reload,setReload] = useState(0);
  const openedRecipient = useRef(false);
  const openedMessage = useRef<string | undefined>(undefined);
  const canSend = data.boxes.some(b=>b.canSend);
  const loadList = useCallback(async () => mailboxFetch<{boxes:Box[];threads:Row[]}>("/api/mailbox?" + new URLSearchParams({box,view,q,page:String(page),...(prospect?{prospect}:{})})),[box,view,q,page,prospect]);

  useEffect(()=>{
    let current = true;
    async function update() {
      try { const list = await loadList(); if(current) {setData(list);setLoading(false);} }
      catch(error) {if(current){setError((error as Error).message);setLoading(false);}}
    }
    const wait=setTimeout(()=>void update(),200);
    const refresh=setInterval(()=>void update(),12000);
    return ()=>{current=false;clearTimeout(wait);clearInterval(refresh);};
  },[loadList,reload]);

  useEffect(()=>{
    if (!thread) return;
    let current=true;
    async function update() {
      try { const result = await mailboxFetch<Viewer>("/api/mailbox?thread="+encodeURIComponent(thread));
        if(current) setDetail(result);
      } catch(error) {if(current){setDetail(null);setError((error as Error).message);}}
    }
    void update();
    const refresh=setInterval(()=>void update(),12000);
    return ()=>{current=false;clearInterval(refresh);};
  },[thread,reload]);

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
    setForm({id:crypto.randomUUID(),mailbox:data.boxes.find(b=>b.canSend)!.id,prospect,subject:"",body:"",to:initialRecipient,cc:"",bcc:"",due:"",attachments:[]});
  },[initialRecipient,canSend,data.boxes,prospect]);

  function select(id:string) {
    setDetail(null);setThread(id);setSelectedText("");setNote("");setRelating(false);setError("");
    const url = id ? "/emails?thread="+encodeURIComponent(id) : "/emails";
    window.history.replaceState(null,"",url);
    if (id && features.write) void mailboxFetch("/api/mailbox",{action:"thread",thread:id,unread:false}).then(()=>setReload(n=>n+1)).catch(()=>{});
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
  function compose(mode:"new"|"reply"|"all"|"forward"|"draft",message?:Message) {
    const reply = mode==="reply" || mode==="all";
    const mailbox = message ? detail?.thread.mailbox : data.boxes.find(b=>b.id===box&&b.canSend)?.id || data.boxes.find(b=>b.canSend)?.id;
    if (!mailbox || !data.boxes.some(b=>b.id===mailbox&&b.canSend)) return;
    const own = data.boxes.find(b=>b.id===mailbox)?.email.toLowerCase();
    const target = message?.outgoing ? message.recipients.to[0] : message?.sender;
    const subject = message ? (reply ? (/^re:/i.test(message.subject) ? message.subject : "Re: "+message.subject) : mode==="forward" ? "Enc: "+message.subject : message.subject) : "";
    const others = mode==="all" ? [...new Set([...(message?.recipients.to ?? []),...(message?.recipients.cc ?? [])])]
      .filter(email=>email.toLowerCase()!==own && email!==target).join(", ") : "";
    setForm({id:mode==="draft" && message ? message.id : crypto.randomUUID(),mailbox,reply:reply ? message?.id : undefined,subject,
      body:mode==="forward" && message ? "\n\n--- Mensagem encaminhada ---\nDe: "+message.sender+"\n"+message.body : mode==="draft" ? message?.body || "" : "",
      to:mode==="draft" ? message?.recipients.to.join(", ") || "" : reply ? target || "" : "",
      cc:mode==="draft" ? message?.recipients.cc.join(", ") || "" : others,bcc:mode==="draft" ? message?.recipients.bcc?.join(", ") || "" : "",
      due:"",attachments:[]});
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
        <label className={styles.field}>Conta<select value={box} onChange={e=>{setBox(e.target.value);setPage(1);select("");}}>
          <option value="">Todas as contas</option>{data.boxes.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select>
        </label>
        {folders.map(([id,label,Icon])=><button key={id} aria-current={view===id} onClick={()=>{setView(id);setPage(1);select("");}}><Icon size={17}/>{label}</button>)}
        {data.boxes.filter(b=>b.error&&(!box||b.id===box)).map(b=><p className="mt-3 text-xs" key={b.id}>{b.name} · {b.error}</p>)}
      </nav>
      <div className={styles.listing} role="region" aria-label="Lista de e-mails" tabIndex={0}>
        <div className={styles.listHeader}><label className={styles.field}><span className={styles.identity}><span>Buscar e-mails</span><Search size={15}/></span>
          <input value={q} onChange={e=>{setQ(e.target.value);setPage(1);}} placeholder="Assunto, remetente ou mensagem" maxLength={160}/></label></div>
        {!data.threads.length && <div className={styles.empty}><Inbox size={24}/><p>{loading ? "Carregando e-mails…" : data.boxes.length ? "Nenhum e-mail nesta lista." : "Nenhuma conta disponível."}</p></div>}
        {data.threads.slice(0,30).map(row=><button className={styles.row} key={row.id} onClick={()=>select(row.id)} aria-current={thread===row.id}>
          <span className={styles.identity}><span className={styles.muted}>{row.sender || row.account}</span><time className={styles.muted}>{date(row.updatedAt)}</time></span>
          <strong>{row.unread ? "● " : ""}{row.subject}</strong><p className={styles.muted}>{row.preview}</p>
        </button>)}
        {(page>1||data.threads.length>30) && <div className="flex justify-between gap-2 p-3"><Button variant="outline" size="sm" disabled={page===1} onClick={()=>setPage(n=>n-1)}>Anterior</Button><Button variant="outline" size="sm" disabled={data.threads.length<=30} onClick={()=>setPage(n=>n+1)}>Próxima</Button></div>}
      </div>
      <div className={styles.reading} role="region" aria-label="Leitura da conversa" tabIndex={0}>
        {thread && <Button className="mb-3 md:hidden" variant="outline" size="sm" onClick={()=>select("")}><ArrowLeft size={15}/> Voltar à lista</Button>}
        {!detail && <div className={styles.empty}><MailOpen size={30}/><p>{thread ? "Abrindo conversa…" : "Selecione um e-mail para ler a conversa."}</p></div>}
        {detail && <>
          <header className={styles.threadHeader}>
            <p className={styles.muted}>{activeBox?.name}</p><h2 className="my-2 text-xl font-semibold break-words">{detail.thread.subject}</h2>
            <div className={styles.actions}>
              {features.write && <Button size="sm" variant="outline" disabled={busy} onClick={()=>void action({action:"thread",thread,archived:!detail.thread.archived})}><Archive size={15}/>{detail.thread.archived ? "Restaurar" : "Arquivar"}</Button>}
              {features.write && !detail.thread.unread && <Button size="sm" variant="outline" disabled={busy} onClick={()=>void action({action:"thread",thread,unread:true})}><Mail size={15}/> Marcar como não lido</Button>}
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
            <p className={styles.messageBody} onMouseUp={e=>{const selection=window.getSelection();setSelectedText(selection?.anchorNode && e.currentTarget.contains(selection.anchorNode) ? selection.toString() : "");}}>{message.body}</p>
            {message.error&&<p role="alert" className="mb-3 text-sm">{message.error}</p>}
            {message.attachments.length>0&&<div className={styles.actions}>{message.attachments.map(file=><a key={file.index} className={buttonVariants({size:"sm",variant:"outline"})} href={"/api/mailbox?file="+message.id+"&index="+file.index}><Paperclip size={15}/>{file.name}</a>)}</div>}
            <footer className={styles.actions+" mt-3"}>
              {activeBox?.canSend && ["sent","received"].includes(message.state) && <>
                <Button size="sm" variant="outline" onClick={()=>compose("reply",message)}><Reply size={15}/> Responder</Button>
                <Button size="sm" variant="ghost" onClick={()=>compose("all",message)}>Responder a todos</Button>
                <Button size="sm" variant="ghost" onClick={()=>compose("forward",message)}>Encaminhar</Button></>}
              {activeBox?.canSend&&message.state==="draft"&&<Button size="sm" variant="outline" onClick={()=>compose("draft",message)}>Editar rascunho</Button>}
              {features.write&&["draft","queued"].includes(message.state)&&<Button size="sm" variant="ghost" onClick={()=>void action({action:"cancel",id:message.id},"Mensagem retirada da fila.")}>Descartar</Button>}
              {features.agenda&&activeBox?.canSend&&message.state==="received"&&message.sender&&<Button size="sm" variant="outline" onClick={()=>setMeeting({message,id:crypto.randomUUID()})}><CalendarPlus size={15}/> Agendar reunião</Button>}
              {features.task&&["received","sent"].includes(message.state)&&<Button size="sm" variant="outline" onClick={()=>task(message)}><ListTodo size={15}/> Criar tarefa</Button>}
              {detail.conversationId&&["received","sent"].includes(message.state)&&<Button size="sm" variant="outline" onClick={()=>whatsapp(message)}><MessageCircle size={15}/> Preparar WhatsApp</Button>}
            </footer>
          </article>)}
          {(detail.notes.length>0||activeBox?.canSend)&&<section className={styles.card}>
            <h3 className="mb-2 font-semibold">Notas internas</h3>
            {detail.notes.map(item=><div className="mb-3 rounded-xl border p-3" key={item.id}>
              <p className={styles.muted}>{item.name||"Equipe"} · {date(item.createdAt)}</p><p className="whitespace-pre-wrap break-words">{item.body}</p></div>)}
            {activeBox?.canSend&&<form className="grid gap-2" onSubmit={async event=>{event.preventDefault();
              if(await action({action:"note",thread,body:note},"Nota adicionada."))setNote("");}}>
              <label className={styles.field}>Adicionar nota<textarea rows={2} value={note} onChange={e=>setNote(e.target.value)} maxLength={10000}/></label>
              <Button type="submit" size="sm" variant="outline" className="justify-self-start" disabled={busy||!note.trim()}>Salvar nota</Button>
            </form>}
          </section>}
        </>}
      </div>
    </div>
    {meeting&&activeBox&&<MeetingDraft id={meeting.id} message={meeting.message} close={()=>setMeeting(null)} saved={text=>{
      setForm({id:crypto.randomUUID(),mailbox:activeBox.id,reply:meeting.message.id,subject:"Convite · "+meeting.message.subject,
        body:text,to:meeting.message.sender,cc:"",bcc:"",due:"",attachments:[]});
      setMeeting(null);setReload(n=>n+1);
    }}/>}
    {form&&<Composer initial={form} boxes={data.boxes.filter(b=>b.canSend)} close={()=>setForm(null)} saved={message=>{setForm(null);setNotice(message);setReload(n=>n+1);}}/>}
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

function Composer({initial,boxes,close,saved}:{initial:Form;boxes:Box[];close:()=>void;saved:(text:string)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [form,setForm]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [files,setFiles]=useState<File[]>([]);
  useEffect(()=>{dialog.current?.showModal();},[]);
  const field=(key:keyof Form,value:string)=>setForm(current=>({...current,[key]:value}));
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();setBusy(true);setError("");
    const submitter=(event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null;
    const mode=submitter?.value==="draft" ? "draft" : "send";
    try {
      if(files.length>10||files.reduce((sum,f)=>sum+f.size,0)>attachmentLimit) throw new Error("Os anexos somados podem ter até 4 MB.");
      const attachments=await Promise.all(files.map(file=>new Promise<MailAttachment>((resolve,reject)=>{
        const reader=new FileReader();reader.onerror=()=>reject(new Error("Não foi possível ler o anexo."));
        reader.onload=()=>resolve({name:file.name,data:String(reader.result).split(",")[1]||""});reader.readAsDataURL(file);
      })));
      const split=(value:string)=>value.split(/[,;\n]+/).map(value=>value.trim()).filter(Boolean);
      await mailboxFetch("/api/mailbox",{action:"compose",message:{...form,to:split(form.to),cc:split(form.cc),bcc:split(form.bcc),mode,
        due:form.due?new Date(form.due).toISOString():undefined,attachments:files.length ? attachments : undefined}});
      saved(mode==="draft"?"Rascunho salvo.":form.due?"Envio agendado.":"Mensagem na fila de envio.");
    } catch(error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }
  return <dialog ref={dialog} className={styles.compose} aria-labelledby="compose-title" onCancel={close}>
    <header className={styles.identity}><h2 id="compose-title" className="text-lg font-semibold">Escrever e-mail</h2><Button variant="ghost" size="sm" aria-label="Fechar" onClick={close}><X size={19}/></Button></header>
    <form className="mt-3 grid gap-3" onSubmit={submit}>
      <label className={styles.field}>Enviar de<select value={form.mailbox} onChange={e=>field("mailbox",e.target.value)} disabled={!!form.reply||busy}>{boxes.map(b=><option key={b.id} value={b.id}>{b.name} · {b.email}</option>)}</select></label>
      <label className={styles.field}>Para<input value={form.to} onChange={e=>field("to",e.target.value)} placeholder="Separe os endereços por vírgula"/></label>
      <div className="grid gap-3 sm:grid-cols-2">{(["cc","bcc"] as const).map(key=><label key={key} className={styles.field}>{key==="cc"?"Cc":"Cco"}<input value={form[key]} onChange={e=>field(key,e.target.value)}/></label>)}</div>
      <label className={styles.field}>Assunto<input value={form.subject} onChange={e=>field("subject",e.target.value)} maxLength={250}/></label>
      <label className={styles.field}>Mensagem<textarea value={form.body} onChange={e=>field("body",e.target.value)} rows={8} maxLength={50000}/></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={styles.field}>Anexos · até 4 MB<input type="file" multiple onChange={e=>setFiles(Array.from(e.target.files ?? []))}/></label>
        <label className={styles.field}>Agendar envio<input type="datetime-local" value={form.due} onChange={e=>field("due",e.target.value)}/></label>
      </div>
      {error&&<p role="alert">{error}</p>}
      <div className={styles.actions}><Button type="submit" value="send" disabled={busy}><Send size={15}/>{form.due?"Agendar envio":"Enviar e-mail"}</Button><Button type="submit" variant="outline" value="draft" disabled={busy}>Salvar rascunho</Button></div>
    </form>
  </dialog>;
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
