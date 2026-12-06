"use client";

import { useCallback, useEffect, useState } from "react";
import { integrationLabels, integrationModules, type IntegrationPermissions } from "@/lib/integration-permissions";
import { Copy, PlugZap, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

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
    if (!window.confirm(`Desconectar “${a.clientName}”? O acesso será revogado imediatamente.`)) return;
    const res = await fetch(`/api/settings/oauth-apps/${a.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) void cargar();
  }

  return (
    <Card id="mcp" data-testid="apps-conectadas" className="scroll-mt-4">
      <CardHeader>
        <CardTitle>Aplicativos conectados</CardTitle>
        <CardDescription>
          Para conectar Claude, ChatGPT ou Claude Code, informe o endereço do servidor e autorize o acesso pela conta do CRM.
        </CardDescription>
        <div className="flex items-center gap-2 pt-1">
          <code className="min-w-0 flex-1 break-all rounded bg-subtle px-2 py-1.5 font-mono text-[12.5px]">
            {mcp || "/api/v1/mcp"}
          </code>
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
      </CardHeader>
      <CardContent>
        {apps === null ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : apps.length === 0 ? (
          <p className="text-sm text-text-2">Nenhum aplicativo conectado.</p>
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
                <Button variant="ghost" size="icon" aria-label={`Desligar ${a.clientName}`} onClick={() => void desconectar(a)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
