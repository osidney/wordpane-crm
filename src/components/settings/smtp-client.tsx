"use client";
import {useSearchParams} from "next/navigation"

import { useState } from "react";
import gallery from "./mail-gallery.module.css";
import { Monitor,Smartphone,GraduationCap,Ticket,BookOpen,Clock,ShieldCheck,MessageSquare,MailCheck, Send, Server, MailOpen, Mail, KeyRound, UserRoundPlus, Hash } from "lucide-react";
import { TechnicalHeading } from "./technical-heading";
import styles from "./technical-settings.module.css";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SmtpInput, SmtpView } from "@/lib/smtp";

type Preview = { id: keyof typeof previewIcons; group:string; text:string; label: string; subject: string; html: string };

const previewIcons = { welcome: Mail, invitation: UserRoundPlus, reset: KeyRound, loginCode: Hash,portalInvite:Ticket,portalCode:Hash,portalPasswordCode:ShieldCheck,portalUpdate:MessageSquare,academyInvite:GraduationCap,academyReminder:Clock,academyNews:BookOpen };

const defaults: SmtpView = {
  enabled: false, pinLoginEnabled: false, host: "", port: 587, security: "starttls", username: "",
  hasPassword: false, fromEmail: "", replyTo: "",
};

export function SmtpClient({ initial, previews }: { initial: SmtpView | null; previews: Preview[] }) {
  const [form, setForm] = useState<SmtpView>(initial ?? defaults);
  const [password, setPassword] = useState("");
  const [mode,display]=useState("Computador");
  const [selected, setSelected] = useState(previews[0]?.id);
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [saved, setSaved] = useState(!!initial?.enabled);
  const [dirty, setDirty] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const preview = previews.find(item => item.id === selected);

  function change(patch: Partial<SmtpView>) {
    setForm(current => ({ ...current, ...patch }));
    setDirty(true);
  }

  async function submit(save: boolean) {
    setBusy(save ? "save" : "send");
    setError("");
    setNotice("");
    const body: SmtpInput = { ...form, password: password || undefined };
    try {
      const response = await fetch("/api/settings/smtp", save ? {
        method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      } : { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível concluir.");
      if (save) {
        setForm(current => ({ ...current, hasPassword: !!current.username }));
        setSaved(form.enabled);
        setDirty(false);
        setPassword("");
        setNotice("Configuração salva.");
      } else {
        setNotice(`O servidor SMTP aceitou o e-mail de teste para ${data.email}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível concluir.");
    } finally {
      setBusy(null);
    }
  }

  const models=useSearchParams().get("aba")==="modelos"
  return <div>{!models?
    <form onSubmit={event => { event.preventDefault(); void submit(true); }} className={styles.panel}>
      <TechnicalHeading icon={Server} title="Servidor SMTP" description="Conexão e identidade do remetente." actions={
        <span className={saved ? "rounded-full bg-brand-tint px-2.5 py-1 text-xs font-semibold text-brand-text" : "rounded-full border bg-card px-2.5 py-1 text-xs text-text-2"}>{saved ? "Ativado" : "Desativado"}</span>
      } />
      <div className={styles.panelBody + " space-y-5"}>
      <fieldset disabled={!!busy} className="space-y-4">
        <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
          <div className="space-y-2"><Label htmlFor="smtp-host">Servidor</Label>
            <Input id="smtp-host" value={form.host} onChange={event => change({ host: event.target.value })} placeholder="smtp.empresa.com.br" required />
          </div>
          <div className="space-y-2"><Label htmlFor="smtp-port">Porta</Label>
            <Input id="smtp-port" type="number" min={1} max={65535} value={form.port || ""} onChange={event => change({ port: Number(event.target.value) })} required />
          </div>
        </div>
        <div className="space-y-2"><Label htmlFor="smtp-security">Criptografia</Label>
          <select id="smtp-security" value={form.security} onChange={event => {
            const security = event.target.value === "tls" ? "tls" : "starttls";
            change({ security, port: security === "tls" ? 465 : 587 });
          }} className="h-10 w-full rounded-lg border bg-background px-3 text-sm">
            <option value="starttls">STARTTLS</option>
            <option value="tls">TLS</option>
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="smtp-user">Usuário SMTP</Label>
            <Input id="smtp-user" autoComplete="off" value={form.username} onChange={event => change({ username: event.target.value })} />
          </div>
          <div className="space-y-2"><Label htmlFor="smtp-pass">Senha SMTP</Label>
            <Input id="smtp-pass" type="password" autoComplete="new-password" value={password} placeholder={form.hasPassword ? "••••••••" : undefined}
              onChange={event => { setPassword(event.target.value); setDirty(true); }} />
          </div>
        </div>
        <div className="space-y-2"><Label htmlFor="smtp-from">E-mail do remetente</Label>
          <Input id="smtp-from" type="email" value={form.fromEmail} onChange={event => change({ fromEmail: event.target.value })} required />
        </div>
        <div className="space-y-2"><Label htmlFor="smtp-reply">E-mail para respostas <span className="text-muted-foreground">(opcional)</span></Label>
          <Input id="smtp-reply" type="email" value={form.replyTo} onChange={event => change({ replyTo: event.target.value })} />
        </div>
        <label className="flex items-center gap-2 rounded-xl border bg-subtle p-3 text-sm font-medium">
          <input type="checkbox" checked={form.enabled} onChange={event => {
            const enabled = event.target.checked;
            change(enabled ? { enabled } : { enabled, pinLoginEnabled: false });
          }} />
          Ativar e-mails de conta
        </label>
        <div className="space-y-2 rounded-xl border bg-subtle p-3">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={form.pinLoginEnabled} disabled={!form.enabled}
              onChange={event => change({ pinLoginEnabled: event.target.checked })} />
            Permitir entrada com código por e-mail
          </label>
          <p className="text-xs text-text-2">Com o SMTP ativo, a equipe pode escolher entre receber um código e entrar com a senha.</p>
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!!busy}><MailCheck size={16} aria-hidden />{busy === "save" ? "Salvando…" : "Salvar configuração"}</Button>
        <Button type="button" variant="outline" disabled={!!busy || !saved || dirty} onClick={() => void submit(false)}>
          <Send size={16} aria-hidden />{busy === "send" ? "Enviando…" : "Enviar teste para mim"}
        </Button>
      </div>
      {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </div>
    </form>:
    <section className={styles.panel}>
      <TechnicalHeading icon={MailOpen} title="Modelos de e-mail" description="Veja as mensagens automáticas da equipe, do portal e dos cursos com a marca da empresa."/>
      <div className={gallery.layout}>
        <div className={gallery.menu}>
          {["Equipe","Portal do cliente","Cursos"].map(group=><div key={group} role="group" aria-label={group}>
            <h3>{group}</h3>
            {previews.filter(item=>item.group===group).map(item=>{
              const Icon=previewIcons[item.id];
              return <button key={item.id} type="button" aria-pressed={selected===item.id} onClick={()=>setSelected(item.id)}>
                <Icon size={16}/>{item.label}
              </button>
            })}
          </div>)}
        </div>
        {preview&&<section className={gallery.preview}>
          <header>
            <div><small>Assunto</small><h3 aria-live="polite">{preview.subject}</h3></div>
            <div role="group" aria-label="Formato da prévia" className={gallery.modes}>
              {["Computador","Celular","Texto"].map((name,index)=>{
                const Icon=[Monitor,Smartphone,Mail][index]!;
                return <button key={name} title={name} aria-label={name} aria-pressed={mode===name} onClick={()=>display(name)}><Icon size={16}/></button>
              })}
            </div>
          </header>
          <p>Prévia com dados de exemplo. Nenhum e-mail será enviado.</p>
          {mode==="Texto"?<pre>{preview.text}</pre>:<iframe key={preview.id} title={preview.label} sandbox="" srcDoc={preview.html} data-phone={mode==="Celular"||undefined}/>}
        </section>}
      </div>
    </section>}
  </div>;
}
