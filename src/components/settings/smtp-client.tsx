"use client";

import { useState } from "react";
import { MailCheck, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SmtpInput, SmtpView } from "@/lib/smtp";

type Preview = { id: string; label: string; subject: string; html: string };

const defaults: SmtpView = {
  enabled: false, host: "", port: 587, security: "starttls", username: "",
  hasPassword: false, fromEmail: "", replyTo: "",
};

export function SmtpClient({ initial, previews }: { initial: SmtpView | null; previews: Preview[] }) {
  const [form, setForm] = useState<SmtpView>(initial ?? defaults);
  const [password, setPassword] = useState("");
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

  return <div className="grid min-w-0 gap-4 xl:grid-cols-2">
    <form onSubmit={event => { event.preventDefault(); void submit(true); }} className="crm-card min-w-0 space-y-5 rounded-2xl border bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold">Servidor SMTP</h2>
        <span className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground">{saved ? "Ativado" : "Desativado"}</span>
      </div>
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
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.enabled} onChange={event => change({ enabled: event.target.checked })} />
          Ativar e-mails de conta
        </label>
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!!busy}><MailCheck size={16} aria-hidden />{busy === "save" ? "Salvando…" : "Salvar configuração"}</Button>
        <Button type="button" variant="outline" disabled={!!busy || !saved || dirty} onClick={() => void submit(false)}>
          <Send size={16} aria-hidden />{busy === "send" ? "Enviando…" : "Enviar teste para mim"}
        </Button>
      </div>
      {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
    <section className="crm-card min-w-0 space-y-4 rounded-2xl border bg-card p-5">
      <h2 className="text-base font-semibold">Modelos de e-mail</h2>
      <div className="flex flex-wrap gap-2" aria-label="Modelos">
        {previews.map(item => <Button key={item.id} type="button" size="sm" aria-pressed={selected === item.id}
          variant={selected === item.id ? "default" : "outline"} onClick={() => setSelected(item.id)}>{item.label}</Button>)}
      </div>
      {preview && <div className="overflow-hidden rounded-xl border">
        <p className="border-b px-3 py-2.5 text-sm"><span className="text-muted-foreground">Assunto</span> · {preview.subject}</p>
        <iframe title={preview.label} srcDoc={preview.html} sandbox="" className="block h-[580px] w-full bg-white" />
      </div>}
    </section>
  </div>;
}
