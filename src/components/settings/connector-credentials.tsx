"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CONNECTOR_META, type ConnectorId } from "@/lib/agenda-connectors";

/**
 * 015 — Las credenciales de un conector externo.
 *
 * Se guardan por su cuenta, no con el botón de la pantalla: primero se validan
 * CONTRA EL PROVEEDOR y solo entonces tocan la base. Unas credenciales que no
 * sirven no llegan a guardarse — el mismo trato que el wizard de WhatsApp.
 *
 * Hacia fuera nunca vuelve un secreto: solo sus últimos 4 y el estado.
 */

type ExternalConnector = Exclude<ConnectorId, "enlace-fijo">;

type Field = {
  name: string;
  label: string;
  placeholder?: string;
  secret?: boolean;
  help?: string;
};

const FIELDS: Record<ExternalConnector, Field[]> = {
  zoom: [
    { name: "accountId", label: "Account ID", placeholder: "abc123..." },
    { name: "clientId", label: "Client ID" },
    { name: "clientSecret", label: "Client Secret", secret: true },
  ],
  google: [
    { name: "clientId", label: "Client ID", placeholder: "…apps.googleusercontent.com" },
    { name: "clientSecret", label: "Client Secret", secret: true },
    {
      name: "refreshToken",
      label: "Refresh token (apenas para configuração manual)",
      secret: true,
      help: "Obtenha o token autorizando seu aplicativo uma vez.",
    },
    {
      name: "calendarId",
      label: "Calendário",
      placeholder: "primary",
      help: "Use “primary” para o seu calendário principal.",
    },
  ],
};

/** Lo que hay que saber ANTES de pegar nada. Son los tropiezos reales. */
const HELP: Record<ExternalConnector, { title: string; items: string[] }> = {
  zoom: {
    title: "Crie um aplicativo Server-to-Server OAuth no Zoom Marketplace",
    items: [
      "Copie o Account ID, o Client ID e o Client Secret.",
      "Habilite as permissões de criar, atualizar e excluir reuniões e consultar o usuário (meeting:write, meeting:update, meeting:delete e user:read).",
      "O teste da conexão consulta o usuário e exige a permissão de leitura.",
    ],
  },
  google: {
    title: "Crie um projeto no Google Cloud e ative a API do Google Agenda",
    items: [
      "Informe o Client ID e o Client Secret do aplicativo Web. Use Autorizar no Google para vincular a conta.",
      "Publique o aplicativo OAuth em produção. No modo de testes, o Google pode revogar a autorização após sete dias e interromper a criação de links.",
    ],
  },
};

type Connection = {
  status: "connected" | "error";
  secretLast4: string | null;
  fields: Record<string, string>;
};

export function ConnectorCredentials({
  connector,
  pendingVisibility = false,
}: {
  connector: ExternalConnector;
  pendingVisibility?: boolean;
}) {
  const meta = CONNECTOR_META[connector];
  const fields = FIELDS[connector];
  const help = HELP[connector];

  const [connection, setConnection] = useState<Connection | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [managed, setManaged] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    setConnection(null);
    setValues({});
    setMessage(null);
    void (async () => {
      const res = await fetch(`/api/settings/${connector}`).catch(() => null);
      if (!res?.ok) return;
      const data = (await res.json()) as { connection: Connection | null; managedAvailable?: boolean };
      setManaged(Boolean(data.managedAvailable));
      setConnection(data.connection);
      if (data.connection) setValues({ ...data.connection.fields });
    })();
  }, [connector]);

  async function submit(mode: "test" | "save") {
    setBusy(true);
    setMessage(null);
    const url =
      mode === "test"
        ? `/api/settings/${connector}/test`
        : `/api/settings/${connector}`;
    const res = await fetch(url, {
      method: mode === "test" ? "POST" : "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(values),
    }).catch(() => null);
    setBusy(false);

    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setMessage({
        kind: "error",
        text:
          data?.error?.message ??
          `Não foi possível conectar a ${meta.label}. Confira as credenciais.`,
      });
      return;
    }
    if (mode === "test") {
      setMessage({ kind: "ok", text: "Conexão bem-sucedida" });
      return;
    }
    const data = (await res.json()) as { connection: Connection };
    setConnection(data.connection);
    setMessage({ kind: "ok", text: `${meta.label} conectado` });
  }

  async function authorizeGoogle(useWordPane=false) {
    setBusy(true);
    try {
      const res=await fetch("/api/settings/google/connect",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(useWordPane?{managed:true}:values)});
      const data=await res.json();
      if(!res.ok) throw new Error(data.error?.message || "Falha ao conectar.");
      window.location.assign(data.url);
    } catch(e){setMessage({kind:"error",text:e instanceof Error?e.message:"Falha ao conectar."});setBusy(false);}
  }
  async function disconnect() {
    setBusy(true);
    const res = await fetch(`/api/settings/${connector}`, { method: "DELETE" }).catch(
      () => null
    );
    setBusy(false);
    if(!res?.ok){setMessage({kind:"error",text:"Falha ao desconectar a conta."});return;}
    setConnection(null);
    setValues({});
    setMessage(null);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{connector==="google" ? "Google Agenda e Meet" : "Ligar "+meta.label}</CardTitle>
        <CardDescription>{connector==="google" ? "Conecte o calendário usado para consultar horários, exibir eventos externos e criar reuniões com o Google Meet." : help.title+"."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {connector==="google" && <>
          {connection?.status==="connected" && <p className="text-sm">Agenda conectada · {connection.fields.calendarId==="primary"?"Agenda principal":connection.fields.calendarId}</p>}
          {connection?.status==="error" && <p role="alert">Reconecte sua agenda para voltar a gerar links do Meet.</p>}
          {pendingVisibility && <p role="status" className="text-sm">Salve a visibilidade dos eventos acima antes de conectar ou trocar a conta.</p>}
          <div className="flex flex-wrap gap-2"><Button disabled={busy||!managed||pendingVisibility} onClick={()=>void authorizeGoogle(true)}>{connection?"Trocar conta":"Conectar Google Agenda"}</Button>
            {connection && <Button variant="outline" disabled={busy} onClick={disconnect}>Desconectar</Button>}</div>
          {!managed && <p className="text-xs text-text-2">A conexão WordPane aguarda a configuração do aplicativo Google pela administração.</p>}
          <button type="button" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)} className="text-sm text-brand-text">Configuração avançada</button>
        </>}
        {(connector!=="google" || advanced) && <>
        <ul className="list-disc space-y-1 pl-5 text-xs text-text-2">
          {help.items.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>

        {connector==="google" && <p className="break-all text-xs text-text-2">URI de redirecionamento autorizado no Google Cloud: <code>{typeof window!=="undefined" ? window.location.origin : ""}/api/settings/google/connect</code></p>}
        {connection?.status === "error" && (
          <p className="rounded-sm border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">
            {meta.label} recusou as credenciais. Os agendamentos continuam disponíveis, mas os links ficam pendentes até a reconexão.
          </p>
        )}

        <div className="space-y-3">
          {fields.map((f) => (
            <div key={f.name} className="space-y-1.5">
              <Label htmlFor={`${connector}-${f.name}`}>{f.label}</Label>
              <Input
                id={`${connector}-${f.name}`}
                type={f.secret ? "password" : "text"}
                value={values[f.name] ?? ""}
                placeholder={
                  f.secret && connection?.secretLast4
                    ? `•••• ${connection.secretLast4}`
                    : f.placeholder
                }
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.name]: e.target.value }))
                }
              />
              {f.help && <p className="text-xs text-text-3">{f.help}</p>}
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {connector==="google" && <Button disabled={busy||pendingVisibility||!values.clientId||!values.clientSecret} onClick={()=>void authorizeGoogle()}>Autorizar no Google</Button>}
          <Button variant="outline" onClick={() => submit("test")} disabled={busy}>
            Testar
          </Button>
          <Button onClick={() => submit("save")} disabled={busy || pendingVisibility}>
            {connection ? "Atualizar" : "Ligar"}
          </Button>
          {connection && connector!=="google" && (
            <button
              type="button"
              onClick={disconnect}
              disabled={busy}
              className="text-sm text-text-3 hover:text-foreground"
            >
              Desligar
            </button>
          )}
        </div>
        </>}
          {message && (
            <span
              className={
                message.kind === "ok"
                  ? "text-sm text-brand-text"
                  : "text-sm text-destructive"
              }
            >
              {message.text}
            </span>
          )}
      </CardContent>
    </Card>
  );
}
