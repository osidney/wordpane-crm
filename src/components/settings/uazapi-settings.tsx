"use client";
import { UazSyncSettings, SyncMode, modes } from "./uaz-sync-settings";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Configuration = {
  accounts: {key:string; name:string; connected:boolean; groupsEnabled:boolean; mode:keyof typeof modes}[];
  configured: boolean;
  connected: boolean;
  canManage: boolean;
  name: string | null;
  baseUrl?: string | null;
};
export function UazapiSettings() {
  const [mode,setMode]=useState<keyof typeof modes>("full");
  const [cfg, setCfg] = useState<Configuration | null>(null);
  const [server, setServer] = useState(""),
    [token, setToken] = useState("");
  const [qr, setQr] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  async function load() {
    const r = await fetch("/api/settings/uazapi", { cache: "no-store" });
    if (!r.ok) throw new Error("Não foi possível consultar a configuração.");
    const data: Configuration = await r.json();
    setCfg(data);

  }
  useEffect(() => {
    void load().catch((e) => setNotice(e.message));
  }, []);
  async function change(method: string, body?: object, key?: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setQr("");
    try {
      const r = await fetch("/api/settings/uazapi" + (key ? "?account="+encodeURIComponent(key) : ""), {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await r.json();
      if (!r.ok)
        throw new Error(data.error?.message ?? "Falha na configuração.");
      if (data.qr) setQr(data.qr);
      setToken("");
      if(method === "PUT") setServer("");
      await load();
      setNotice(
        typeof data.groupsEnabled === "boolean"
          ? data.groupsEnabled ? "Conversas em grupo ativadas." : "Conversas em grupo desativadas."
          : method === "DELETE"
          ? "Integração removida."
          : data.connected
            ? "WhatsApp conectado."
            : "Instância configurada. Vincule o WhatsApp pelo QR Code e atualize o status.",
      );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Falha na configuração.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mb-6 rounded-xl border border-border bg-card p-5">
      <h2 className="text-lg font-semibold">WhatsApp via Uazapi</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Cada conta tem seus próprios contatos, conversas e ofertas.
      </p>
      <ul className="mt-3 space-y-2">{cfg?.accounts.map(account => <li key={account.key} className="rounded-lg border p-3">
        <div className="text-sm font-semibold">{account.name}</div><span className="text-xs text-text-3">{account.connected ? "Conectada" : "Aguardando conexão"}</span>
        {cfg.canManage && <small className="ml-2 text-text-2">{modes[account.mode]}</small>}
        {cfg.canManage && <UazSyncSettings account={account.key} groups={account.groupsEnabled} onSaved={load}/>}
        {cfg.canManage && account.mode==="full" && <label className="mt-3 flex items-start gap-2 text-sm">
          <input type="checkbox" checked={account.groupsEnabled} disabled={busy} className="mt-1 accent-primary"
            onChange={(event) => void change("POST", { action: "groups", key: account.key, enabled: event.target.checked })} />
          <span>Conversas em grupo <small className="block text-muted-foreground">Receba novas mensagens de grupos deste número e responda pela caixa de entrada.</small></span>
        </label>}
        {cfg.canManage && <div className="mt-2 flex flex-wrap gap-2">
          {!account.connected && <Button type="button" variant="outline" disabled={busy} onClick={() => void change("POST",{action:"pair",key:account.key})}>Gerar QR Code</Button>}
          <Button type="button" variant="outline" disabled={busy} onClick={() => void change("POST",{action:"refresh",key:account.key})}>Verificar conexão</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => void change("DELETE",undefined,account.key)}>Desconectar do CRM</Button>
        </div>}
      </li>)}</ul>
      {cfg?.canManage && (
        <form
          className="mt-4 grid max-w-lg gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void change("PUT", { baseUrl: server, token, mode });
          }}
        >
          <label className="grid gap-1 text-sm">
            URL do servidor
            <input
              type="url"
              required
              placeholder="https://sua-instancia.uazapi.com"
              value={server}
              onChange={(e) => setServer(e.target.value)}
              className="rounded-md border bg-background px-3 py-2"
            />
          </label>
          <label className="grid gap-1 text-sm">
            Token da instância
            <input
              type="password"
              required
              autoComplete="new-password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              className="rounded-md border bg-background px-3 py-2"
            />
          </label>
          <SyncMode value={mode} onChange={setMode}/>
          <p className="text-xs text-muted-foreground">Aplicado a contas novas. Atualizar o token preserva as regras existentes.{mode==="selective" && " Para liberar, envie 🚀🚀 pelo WhatsApp. Para pausar, envie 🔒🔒. O destinatário verá os comandos."}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              Adicionar ou atualizar conta
            </Button>
          </div>
        </form>
      )}
      {qr && (
        <Image
          unoptimized
          src={qr}
          width={240}
          height={240}
          alt="QR Code para vincular o WhatsApp à instância"
          className="mt-4"
        />
      )}
      {notice && (
        <p role="status" className="mt-3 text-sm">
          {notice}
        </p>
      )}
    </section>
  );
}
