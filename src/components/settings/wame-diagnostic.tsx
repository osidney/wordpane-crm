"use client";

import { useId, useState, type FormEvent } from "react";
import { Activity, ExternalLink, LoaderCircle, Plug, ShieldCheck, Smartphone, Webhook } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { WameSnapshot } from "@/server/wame/instance";

export function WameDiagnostic() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Activity size={15} aria-hidden /> Verificar WAME
      </Button>
      {open && <InstanceCheck onClose={() => setOpen(false)} />}
    </>
  );
}

function InstanceCheck({ onClose }: { onClose: () => void }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<WameSnapshot | null>(null);
  const [error, setError] = useState("");

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const key = new FormData(form).get("key");
    form.reset();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch("/api/settings/whatsapp/test/wame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
        cache: "no-store",
        redirect: "error",
      });
      const data = await res.json();
      if (res.ok && data?.ok === true) setResult(data);
      else setError(data?.error?.message || "Não foi possível verificar a instância.");
    } catch {
      setError("Falha na consulta. Confira sua conexão e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <CrmDialog
      icon={Plug}
      title="Verificar instância WAME"
      description="Conta própria · Somente consulta"
      onClose={onClose}
      busy={busy}
      footer={
        <>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Fechar</Button>
          <Button type="submit" form={id} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" size={15} /> : <Activity size={15} />}
            {busy ? "Verificando…" : "Verificar instância"}
          </Button>
        </>
      }
    >
      <form id={id} className="space-y-4" onSubmit={check} autoComplete="off">
        <p className="text-sm text-muted-foreground">
          Use a chave da sua instância para conferir o estado do WhatsApp na WAME. A consulta preserva o canal atual do CRM.
        </p>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label htmlFor={id + "-key"}>Chave da instância</Label>
            <a href="https://dash.wame.api.br/" rel="noopener noreferrer" target="_blank"
              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text">
              Painel WAME <ExternalLink size={13} aria-hidden />
            </a>
          </div>
          <Input id={id + "-key"} data-dialog-autofocus name="key" type="password" required maxLength={256}
            placeholder="Cole a chave da WAME" autoComplete="off" spellCheck={false} disabled={busy}
            onChange={() => { setError(""); setResult(null); }} />
          <p className="text-xs text-muted-foreground">O CRM consulta a WAME e descarta a chave após o teste.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {result && (
          <div role="status" className="space-y-3">
            <dl className="divide-y rounded-xl border bg-subtle px-4 text-sm">
              {[
                { icon: Smartphone, name: "Telefone", value: result.connected ? "Conectado" : "Desconectado" },
                { icon: ShieldCheck, name: "Instância", value: result.blocked ? "Bloqueada" : "Sem bloqueio" },
                { icon: Webhook, name: "Webhook", value: { enabled: "Ativado", disabled: "Desativado", unknown: "Não informado" }[result.webhook] },
              ].map(({ icon: Icon, name, value }) => (
                <div key={name} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <dt className="flex items-center gap-2"><Icon size={15} className="text-brand-text" />{name}</dt>
                  <dd className="font-semibold">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-sm">
              {result.blocked ? "Verifique o bloqueio no painel da WAME." : !result.connected
                ? "Confira a conexão do telefone no painel da WAME."
                : "O telefone está conectado à WAME. A modalidade oficial precisa ser confirmada no painel do provedor."}
            </p>
          </div>
        )}
        <p className="border-t pt-3 text-xs text-muted-foreground">
          Este teste não ativa o envio nem o recebimento de mensagens no CRM.
        </p>
      </form>
    </CrmDialog>
  );
}
