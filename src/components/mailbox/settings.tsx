"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, Mail, Plus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { mailboxFetch } from "./api";
import styles from "./mailbox.module.css";

type Grant = {memberId:string;canSend:boolean};
type Member = {id:string;name:string;email:string};
type Account = {id:string;name:string;email:string;active:boolean;syncedAt:string|null;error:string|null;grants:Grant[]};
type View = { accounts:Account[]; team:Member[] };

export function MailboxSettings({ initial, timezone }: {initial:View; timezone:string}) {
  const [view,setView] = useState(initial);
  const [open,setOpen] = useState(!initial.accounts.length);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [status,setStatus] = useState("");
  const [grants,setGrants] = useState<Grant[]>([]);
  async function request(input:unknown) {
    setError(""); setStatus(""); setBusy(true);
    try {
      await mailboxFetch("/api/settings/mailbox",input);
      setView(await mailboxFetch<View>("/api/settings/mailbox"));
      setStatus("Configuração salva.");
      return true;
    } catch(error) { setError((error as Error).message); return false; }
    finally {setBusy(false);}
  }
  async function connect(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const get = (key:string) => String(form.get(key) ?? "");
    const endpoint = (protocol:string) => ({
      host:get(protocol+"Host"),port:Number(get(protocol+"Port")),username:get(protocol+"User") || get("email"),password:get(protocol+"Password"),
    });
    if (await request({ action:"connect",settings:{name:get("name"),email:get("email"),imap:endpoint("imap"),smtp:endpoint("smtp"),
      signature:get("signature"),historyDays:Number(get("historyDays")),grants} })) {
      setOpen(false);setGrants([]);
    }
  }
  return <div className={styles.settings+" grid gap-4"}>
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={()=>setOpen(!open)}><Plus size={16}/> Conectar conta</Button>
      <Link href="/emails" className={buttonVariants()}>Abrir caixa de e-mail <ArrowRight size={16}/></Link>
    </div>
    {error && <p role="alert" className="text-sm text-danger">{error}</p>}{status && <p role="status" className="text-sm">{status}</p>}
    {open && <form onSubmit={connect} className="grid gap-4 rounded-2xl border bg-bg-raised p-5">
      <h2 className="text-lg font-semibold">Conectar por IMAP e SMTP</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Nome da conta<input required name="name" placeholder="Comercial" maxLength={100}/></label>
        <label>Endereço de e-mail<input required name="email" type="email" placeholder="comercial@empresa.com.br"/></label>
      </div>
      {(["imap","smtp"] as const).map(protocol => <fieldset key={protocol} className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        <legend className="px-2 font-medium">{protocol === "imap" ? "Recebimento · IMAP" : "Envio · SMTP"}</legend>
        <label>Servidor<input required name={protocol+"Host"} placeholder={protocol+".empresa.com.br"}/></label>
        <label>Porta<select name={protocol+"Port"}>{(protocol === "imap" ? [993,143] : [465,587]).map((port,i)=><option key={port} value={port}>{port} · {i ? "STARTTLS" : "TLS"}</option>)}</select></label>
        <label>Usuário<input name={protocol+"User"} placeholder="Mesmo endereço da conta" autoComplete="off"/></label>
        <label>Senha ou senha de aplicativo<input required type="password" name={protocol+"Password"} autoComplete="new-password"/></label>
      </fieldset>)}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Histórico inicial<select name="historyDays" defaultValue="30">{[7,30,90].map(day=><option key={day} value={day}>Últimos {day} dias</option>)}</select></label>
        <label>Assinatura<textarea name="signature" rows={2} maxLength={1000}/></label>
      </div>
      <Grants team={view.team} grants={grants} onChange={setGrants}/>
      <Button disabled={busy} className="justify-self-start" type="submit">{busy ? "Verificando conexão…" : "Testar e conectar"}</Button>
    </form>}
    {view.accounts.map(account=><AccountSettings key={account.id} account={account} team={view.team} timezone={timezone} busy={busy} save={request}/>)}
  </div>;
}

function Grants({team,grants,onChange}:{team:Member[];grants:Grant[];onChange:(grants:Grant[])=>void}) {
  return <details className="rounded-xl border p-3">
    <summary className="cursor-pointer font-medium">Acesso da equipe</summary>
    <div className="mt-2 grid gap-2">
      {team.map(person=><label className="flex flex-wrap items-center justify-between gap-2 text-sm" key={person.id}>
        <span>{person.name}</span>
        <select aria-label={"Permissão de " + person.name} className="!w-auto" value={grants.some(g=>g.memberId===person.id) ? grants.find(g=>g.memberId===person.id)?.canSend ? "send" : "read" : ""}
          onChange={event=>onChange([...grants.filter(g=>g.memberId!==person.id),...(event.target.value ? [{memberId:person.id,canSend:event.target.value==="send"}] : [])])}>
          <option value="">Sem acesso</option><option value="read">Visualizar</option><option value="send">Visualizar e enviar</option>
        </select>
      </label>)}
    </div>
  </details>;
}

function AccountSettings({account,team,timezone,busy,save}:{account:Account;team:Member[];timezone:string;busy:boolean;save:(input:unknown)=>Promise<boolean>}) {
  const [grants,setGrants] = useState(account.grants);
  const [active,setActive] = useState(account.active);
  return <article className="grid gap-3 rounded-2xl border bg-bg-raised p-5">
    <header className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text"><Mail size={18} aria-hidden /></span>
      <div className="min-w-0 break-words"><h2 className="font-semibold">{account.name}</h2><p className="text-sm text-text-2">{account.email}</p></div>
    </header>
    <p className="text-sm text-text-2">{account.error || (!account.active ? "Conta pausada" : account.syncedAt ? "Sincronizada em " + new Date(account.syncedAt).toLocaleString("pt-BR",{timeZone:timezone}) : "Aguardando primeira sincronização")}</p>
    <Grants team={team} grants={grants} onChange={setGrants}/>
    <label className="flex items-center gap-2"><input type="checkbox" className="!w-auto" checked={active} onChange={e=>setActive(e.target.checked)}/> Conta ativa</label>
    <Button variant="outline" className="justify-self-start" disabled={busy} onClick={()=>void save({action:"grants",id:account.id,grants,active})}>Salvar acesso</Button>
  </article>;
}
