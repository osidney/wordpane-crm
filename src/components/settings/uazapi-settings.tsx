"use client";
import Image from "next/image";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

type Configuration = {
  configured: boolean;
  connected: boolean;
  canManage: boolean;
  name: string | null;
  baseUrl?: string | null;
};
export function UazapiSettings() {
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
    if (data.baseUrl) setServer(data.baseUrl);
  }
  useEffect(() => {
    void load().catch((e) => setNotice(e.message));
  }, []);
  async function change(method: string, body?: object) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setQr("");
    try {
      const r = await fetch("/api/settings/uazapi", {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await r.json();
      if (!r.ok)
        throw new Error(data.error?.message ?? "Falha na configuração.");
      if (data.qr) setQr(data.qr);
      setToken("");
      await load();
      setNotice(
        method === "DELETE"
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
        {cfg?.configured
          ? `${cfg.name ?? "Instância"} · ${cfg.connected ? "Conectada" : "Aguardando conexão"}`
          : "Conecte uma instância Uazapi para enviar mensagens, botões e carrosséis."}
      </p>
      {cfg?.canManage && (
        <form
          className="mt-4 grid max-w-lg gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void change("PUT", { baseUrl: server, token });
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
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>
              {cfg.configured ? "Atualizar credenciais" : "Conectar instância"}
            </Button>
            {cfg.configured && (
              <>
                {!cfg.connected && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void change("POST", { action: "pair" })}
                  >
                    Gerar QR Code
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void change("POST", { action: "refresh" })}
                >
                  Verificar conexão
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void change("DELETE")}
                >
                  Desconectar do CRM
                </Button>
              </>
            )}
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
