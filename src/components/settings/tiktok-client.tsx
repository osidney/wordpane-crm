"use client";
import { useRouter } from "next/navigation";
import { ConnectionPanel, Fact } from "./connection-panel";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Info } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ZernioConnect } from "@/components/settings/zernio-connect";

/**
 * 022 — Conexión del canal de TikTok.
 *
 * Una sola fuente: Zernio (TikTok no entrega mensajes a una app propia). Misma
 * forma que los demás canales: la llave se prueba contra la plataforma ANTES
 * de guardar, se cifra, y hacia fuera solo se enseña su cola. La pantalla solo
 * existe si el canal está encendido con `CHANNELS` (ADR-001).
 *
 * TikTok impone reglas que ningún otro canal tiene. Se dicen aquí, antes de
 * conectar, para que nadie las descubra con un mensaje rechazado.
 */

type Connection = {
  accountRef: string;
  username: string | null;
  status: "connected" | "reconnect_required";
  tokenLast4: string;
  hasWebhookSecret: boolean;
};

const PASOS = [
  "Vincule a conta em Accounts → Connect no painel do Zernio.",
  "Gere a chave no Zernio em Settings → API Keys. Ela começa com sk_ e é exibida uma única vez.",
];

const REGLAS = [
  "Use uma conta TikTok Business registrada fora da União Europeia, da Suíça e do Reino Unido, com as mensagens diretas ativadas.",
  "Para conversar pelo TikTok, o cliente precisa enviar a primeira mensagem.",
  "Você pode enviar até dez respostas nas 48 horas após a última mensagem. Depois disso, aguarde uma nova mensagem do cliente.",
  "Cada mensagem aceita até 6.000 caracteres de texto. Este canal ainda não envia imagens.",
];

export function TiktokClient() {
  const router = useRouter();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refetch = useCallback(async () => {
    const c = await fetch("/api/settings/tiktok")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (c) setConnection(c.connection);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  if (!loaded) return <p className="text-sm text-muted-foreground">Carregando…</p>;

  return (
    <div className="space-y-4">
      {connection?.status === "reconnect_required" && (
        <div className="flex items-start gap-2 rounded-lg border border-danger-soft bg-danger-tint p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div>
            <p className="font-medium text-danger-text">A chave de API do Zernio expirou ou foi revogada.</p>
            <p className="text-danger-text opacity-80">
              Os envios pelo TikTok estão pausados. Cole uma nova chave abaixo para reconectar.
            </p>
          </div>
        </div>
      )}

      {connection?.status === "connected" && (
        <ConnectionPanel
          channel="tiktok"
          name={connection.username ? "@" + connection.username : connection.accountRef}
          info={
            <>
              <Fact label="Conexão">{"Zernio"}</Fact>
              <Fact label="Credencial">•••• {connection.tokenLast4}</Fact>
            </>
          }
          actions={<Link href="/inbox">Abrir caixa de entrada</Link>}
        >
          <Fact label="Identificador da conta">{connection.accountRef}</Fact>
        </ConnectionPanel>
      )}
      <details className="rounded-2xl border bg-card p-4" open={connection?.status !== "connected"}>
        <summary className="cursor-pointer font-semibold">Configuração da conexão</summary>
        <div className="mt-4 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Requisitos do TikTok</CardTitle>
              <CardDescription>
                O TikTok aplica estas regras às mensagens diretas de contas comerciais.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="list-disc space-y-1.5 pl-5 text-sm text-text-2">
                {REGLAS.map((regla, i) => (
                  <li key={i}>{regla}</li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{connection ? "Reconectar TikTok" : "Conectar TikTok"}</CardTitle>
              <CardDescription>
                As mensagens diretas do TikTok chegam à caixa de entrada pela sua conta do Zernio,
                identificadas pelo canal.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <ul className="list-disc space-y-1 pl-5 text-xs text-text-2">
                {PASOS.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>

              <ZernioConnect
                endpoint="/api/settings/tiktok"
                what="sua conta do TikTok"
                idPrefix="tt"
                onSaved={() => {
                  void refetch();
                  router.refresh();
                }}
              />
            </CardContent>
          </Card>

          <p className="flex items-start gap-2 text-xs text-text-2">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              O CRM registra o webhook no Zernio para suas contas conectadas. Se as mensagens pararem de
              chegar, consulte{" "}
              <Link href="/settings/channels" className="font-semibold underline">
                o status dos canais
              </Link>
              .
            </span>
          </p>
        </div>
      </details>
    </div>
  );
}
