"use client";

import { useCallback, useEffect, useState } from "react";
import { integrationLabels, integrationModules, type IntegrationPermissions } from "@/lib/integration-permissions";
import { Copy, PlugZap, Trash2 } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { TechnicalHeading } from "./technical-heading";
import styles from "./technical-settings.module.css";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type App = {
  id: string;
  clientName: string;
  redirectHost: string;
  user: { name: string; email: string };
  scopes: ("read" | "operate" | "configure")[];
  permissions: IntegrationPermissions | null;
  createdAt: string;
  lastUsedAt: string | null;
  requestCount: number;
};

const TITULOS: Record<App["scopes"][number], string> = {
  read: "Ler",
  operate: "Operar",
  configure: "Configurar o agente",
};

function fecha(iso: string | null) {
  if (!iso) return "nunca";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" });
}

/**
 * 069 — Las apps conectadas por OAuth (claude.ai, ChatGPT, Claude Code sin
 * llave). Cada una actúa como quien la autorizó; desconectarla es inmediato.
 */
export function OAuthApps({ origen }: { origen: string }) {
  const [apps, setApps] = useState<App[] | null>(null);
  const [disconnecting, setDisconnecting] = useState<App | null>(null);
  const [disconnectBusy, setDisconnectBusy] = useState(false);
  const [disconnectError, setDisconnectError] = useState("");
  const mcp = `${origen}/api/v1/mcp`;
  const [copiado, setCopiado] = useState(false);

  const cargar = useCallback(async () => {
    const res = await fetch("/api/settings/oauth-apps").catch(() => null);
    if (!res?.ok) return;
    setApps(((await res.json()) as { apps: App[] }).apps);
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function desconectar(a: App) {
    setDisconnectBusy(true);
    setDisconnectError("");
    try {
      const response = await fetch(`/api/settings/oauth-apps/${a.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error?.message || "Não foi possível desconectar o aplicativo.");
      setDisconnecting(null);
      await cargar();
    } catch (err) {
      setDisconnectError(err instanceof Error ? err.message : "Não foi possível desconectar o aplicativo.");
    } finally {
      setDisconnectBusy(false);
    }
  }

  return (
    <div className={styles.twoColumns}>
      <Card id="mcp" data-testid="apps-conectadas" className={styles.panel}>
        <TechnicalHeading icon={PlugZap} title="Servidor MCP" description="Informe o endereço do servidor no Claude, no ChatGPT ou no Claude Code e autorize pela sua conta do CRM." />
        <CardContent className={styles.panelBody}>
          <div className={styles.endpoint}>
            <code>{mcp}</code>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(mcp).then(() => setCopiado(true), () => setCopiado(false));
            }}
          >
            <Copy className="h-4 w-4" /> {copiado ? "Copiada" : "Copiar"}
          </Button>
          </div>
        </CardContent>
      </Card>
      <Card className={styles.panel}>
        <TechnicalHeading icon={PlugZap} title="Aplicativos conectados" description="Consulte as permissões e o uso de cada aplicativo autorizado." />
        <CardContent className={styles.panelBody}>
        {apps === null ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : apps.length === 0 ? (
          <p className={styles.empty}>Nenhum aplicativo conectado.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {apps.map((a) => (
              <li key={a.id} className="flex items-start gap-3 px-3 py-2.5">
                <PlugZap className="mt-0.5 h-4 w-4 shrink-0 text-text-3" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {a.clientName} <span className="font-mono text-xs font-normal text-text-3">{a.redirectHost}</span>
                  </p>
                  <p className="text-xs text-text-2">
                    Conectado por {a.user.name || a.user.email} ({a.user.email}) em {fecha(a.createdAt)}
                  </p>
                  {a.permissions && <p className="mt-1 text-xs text-text-2">
                    {integrationModules.filter(section => a.permissions?.[section]).map(section =>
                      integrationLabels[section] + (a.permissions?.[section] === "operate" ? " (operar)" : " (leitura)")
                    ).join(" · ") || "Acesso apenas à identificação da conexão"}
                  </p>}
                  <p className="text-xs text-text-3">
                    {!a.permissions && a.scopes.map((s) => TITULOS[s]).join(" · ")} — último uso: {fecha(a.lastUsedAt)} · {a.requestCount}{" "}
                    requisições
                  </p>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Desligar ${a.clientName}`} onClick={() => { setDisconnectError(""); setDisconnecting(a); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
    {disconnecting && <ConfirmActionDialog title="Desconectar aplicativo?" icon={PlugZap}
      confirmLabel="Desconectar" pendingLabel="Desconectando…" busy={disconnectBusy} error={disconnectError}
      onClose={() => setDisconnecting(null)} onConfirm={() => void desconectar(disconnecting)}>
      O acesso de <strong>{disconnecting.clientName}</strong> será revogado imediatamente.
    </ConfirmActionDialog>}
    </div>
  );
}
