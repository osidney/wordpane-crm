"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { BookOpen, Copy, KeyRound, Plus, Terminal, Trash2 } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { TechnicalHeading } from "./technical-heading";
import styles from "./technical-settings.module.css";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { integrationModules, integrationLabels, type IntegrationPermissions } from "@/lib/integration-permissions";

type Scope = "read" | "operate" | "send" | "configure";
type Llave = {
  id: string;
  name: string;
  prefix: string;
  last4: string;
  scopes: Scope[];
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
  expiresAt: string | null;
  permissions?: IntegrationPermissions;
};

const labels: Record<Scope, string> = { read: "Leitura", operate: "Operação", send: "Enviar mensagens", configure: "Configurar o agente" };

function fecha(iso: string | null) {
  if (!iso) return "nunca";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Ajustes → API. Las llaves con las que n8n, un script o un agente con MCP le
 * hablan a este CRM. El valor completo se ve UNA vez, al crearla.
 */
export function ApiKeysClient({ origen }: { origen: string }) {
  const [lista, setLista] = useState<Llave[] | null>(null);
  const [revoking, setRevoking] = useState<Llave | null>(null);
  const [revokeBusy, setRevokeBusy] = useState(false);
  const [revokeError, setRevokeError] = useState("");
  const [max, setMax] = useState(10);
  const [creando, setCreando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [permissions, setPermissions] = useState<IntegrationPermissions>({});
  const [expiresInDays, setExpiresInDays] = useState("90");
  const [canSend, setCanSend] = useState(false);
  const [testResult, setTestResult] = useState("");
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [recien, setRecien] = useState<{ nombre: string; secreto: string } | null>(null);
  const [copiado, setCopiado] = useState(false);
  const base = `${origen}/api/v1`;

  const cargar = useCallback(async () => {
    const res = await fetch("/api/settings/api-keys").catch(() => null);
    if (!res?.ok) return;
    const d = (await res.json()) as { keys: Llave[]; max: number };
    setLista(d.keys);
    setMax(d.max);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function testConnection(secret: string) {
    setTesting(true);
    setTestResult("");
    try {
      const response = await fetch("/api/v1/me", {
        headers: { Authorization: "Bearer " + secret }, credentials: "omit", cache: "no-store",
      });
      setTestResult(response.ok ? "Conexão confirmada." : "A API recusou a credencial.");
    } catch {
      setTestResult("Não foi possível testar a conexão.");
    } finally {
      setTesting(false);
    }
  }

  async function crear() {
    setGuardando(true);
    setError(null);
    const res = await fetch("/api/settings/api-keys", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: nombre, permissions, expiresInDays: Number(expiresInDays), scopes: canSend ? ["send"] : ["read"] }),
    }).catch(() => null);
    setGuardando(false);
    const d = (await res?.json().catch(() => null)) as
      | { secret?: string; key?: Llave; error?: { message?: string } }
      | null;
    if (!res?.ok || !d?.secret) {
      setError(d?.error?.message ?? "Não foi possível criar a chave. Verifique a conexão.");
      return;
    }
    setRecien({ nombre, secreto: d.secret });
    setCopiado(false);
    setCreando(false);
    setNombre("");
    setPermissions({});
    setCanSend(false);
    setTestResult("");
    void cargar();
  }

  async function revocar(l: Llave) {
    setRevokeBusy(true);
    setRevokeError("");
    try {
      const response = await fetch(`/api/settings/api-keys/${l.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error?.message || "Não foi possível revogar a chave.");
      setRevoking(null);
      await cargar();
    } catch (err) {
      setRevokeError(err instanceof Error ? err.message : "Não foi possível revogar a chave.");
    } finally {
      setRevokeBusy(false);
    }
  }

  async function copiar(texto: string) {
    try { await navigator.clipboard.writeText(texto); setCopiado(true); } catch { setCopiado(false); }
  }

  return (
    <div className={styles.twoColumns}>
      <Card className={styles.panel}>
        <TechnicalHeading icon={KeyRound} title="Chaves de API" description="Crie credenciais com permissões específicas para cada integração." />
        <CardContent className={styles.panelBody}>
          <div className={styles.endpoint}><code>{base}</code></div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 py-3 text-sm">
            <Link href="/settings/api/docs" className="inline-flex items-center gap-1 font-semibold text-brand-ink hover:underline">
              <BookOpen className="h-4 w-4" /> Ver documentação
            </Link>
            <a href="/api/v1/openapi.json" target="_blank" rel="noreferrer" className="font-semibold text-brand-ink hover:underline">
              OpenAPI (JSON)
            </a>
          </p>
          <div className="space-y-3">
          {recien && (
            <div className="space-y-2 rounded-md border bg-brand-tint p-3" data-testid="llave-nueva">
              <p className="text-sm font-semibold">
                Chave “{recien.nombre}” criada. Copie agora. Ela só será exibida uma vez.
              </p>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-1.5 font-mono text-[12.5px]">
                  {recien.secreto}
                </code>
                <Button size="sm" variant="outline" onClick={() => void copiar(recien.secreto)}>
                  <Copy className="h-4 w-4" /> {copiado ? "Copiada" : "Copiar"}
                </Button>
              </div>
              <Button size="sm" variant="outline" disabled={testing} onClick={() => void testConnection(recien.secreto)}>
                {testing ? "Testando…" : "Testar conexão"}
              </Button>
              {testResult && <p role="status" className="text-sm">{testResult}</p>}
              <Button size="sm" variant="ghost" onClick={() => { setRecien(null); setTestResult(""); }}>
                Já salvei
              </Button>
            </div>
          )}

          {lista === null ? (
            <p className="text-sm text-muted-foreground">Carregando…</p>
          ) : lista.length === 0 && !creando ? (
            <p className={styles.empty}>Nenhuma chave criada.</p>
          ) : (
            <ul className="divide-y rounded-xl border">
              {lista.map((l) => (
                <li key={l.id} className="flex items-start gap-3 px-3 py-2.5">
                  <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-text-3" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{l.name}</p>
                    <p className="font-mono text-[12.5px] text-text-2">
                      {l.prefix}…{l.last4}
                    </p>
                    <p className="text-xs text-text-3">
                      {l.permissions ? integrationModules.filter(module => l.permissions?.[module]).map(module => integrationLabels[module]).join(" · ") || "Identificação da conexão" : l.scopes.map(scope => labels[scope]).join(" · ")} —
                      último uso: {fecha(l.lastUsedAt)} · {l.requestCount} requisições{l.expiresAt && " · Validade: " + fecha(l.expiresAt)}
                    </p>
                  </div>
                  <Button variant="ghost" size="icon" aria-label={`Revogar ${l.name}`} onClick={() => { setRevokeError(""); setRevoking(l); }}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          {!creando && (lista?.filter(key => !key.expiresAt || Date.parse(key.expiresAt) > Date.now()).length ?? 0) < max && (
            <Button
              size="sm"
              onClick={() => {
                setCreando(true);
                setError(null);
              }}
            >
              <Plus className="h-4 w-4" /> Nova chave
            </Button>
          )}

          {creando && (
            <div className="space-y-3 rounded-md border bg-subtle p-3" data-testid="form-llave">
              <div className="space-y-1.5">
                <Label htmlFor="ak-nombre">Nome</Label>
                <Input
                  id="ak-nombre"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="n8n de acompanhamento"
                  maxLength={80}
                  autoFocus
                />
              </div>
              <fieldset className="grid gap-2">
                <legend className="mb-2 text-sm font-semibold">Permissões da chave</legend>
                {integrationModules.map(module => <label key={module} className="flex items-center justify-between gap-3 rounded-lg border bg-card px-3 py-2 text-sm">
                  {integrationLabels[module]}
                  <select className="rounded-md border bg-background px-2 py-1" value={permissions[module] ?? ""}
                    onChange={event => {
                      const value = event.target.value;
                      setPermissions(previous => {
                        const updated = {...previous};
                        if (value === "read" || value === "operate") updated[module] = value;
                        else delete updated[module];
                        return updated;
                      });
                      if (module === "inbox" && value !== "operate") setCanSend(false);
                    }}>
                    <option value="">Sem acesso</option>
                    <option value="read">Somente leitura</option>
                    <option value="operate">Ler e operar</option>
                  </select>
                </label>)}
                {permissions.inbox === "operate" && <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={canSend} onChange={event => setCanSend(event.target.checked)} />
                  Permitir enviar mensagens pelo WhatsApp
                </label>}
                <p className="text-xs text-text-2">Criar um contato com oportunidade exige acesso de operação em Contatos e Funis de vendas.</p>
              </fieldset>
              <label className="flex items-center gap-3 text-sm">
                Validade
                <select className="rounded-md border bg-background px-2 py-1" value={expiresInDays} onChange={event => setExpiresInDays(event.target.value)}>
                  {[30, 90, 180, 365].map(days => <option value={days} key={days}>{days} dias</option>)}
                </select>
              </label>
              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {error}
                </p>
              )}
              <div className="flex gap-2">
                <Button size="sm" disabled={guardando || !nombre.trim()} onClick={() => void crear()}>
                  {guardando ? "Criando…" : "Criar chave"}
                </Button>
                <Button size="sm" variant="outline" disabled={guardando} onClick={() => setCreando(false)}>
                  Cancelar
                </Button>
              </div>
            </div>
          )}
          </div>
        </CardContent>
      </Card>
      <Card className={styles.panel}>
        <TechnicalHeading icon={Terminal} title="Usar no n8n, Make ou em código" description="Use o cabeçalho Authorization para enviar a chave e testar a conexão." />
        <CardContent className={styles.panelBody}><pre className="overflow-x-auto rounded-xl bg-subtle p-3 text-xs">{`curl '${base}/me' -H "Authorization: Bearer $WORDPANECRM_API_KEY"`}</pre></CardContent>
      </Card>
      {revoking && <ConfirmActionDialog title="Revogar chave de API?" icon={KeyRound}
        confirmLabel="Revogar chave" pendingLabel="Revogando…" busy={revokeBusy} error={revokeError}
        onClose={() => setRevoking(null)} onConfirm={() => void revocar(revoking)}>
        As integrações que usam a chave <strong>{revoking.name}</strong> perderão o acesso imediatamente.
      </ConfirmActionDialog>}
    </div>
  );
}
