"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Cable, Unplug } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { AgendaPanel } from "./agenda-panel";
import type { ConnectionStatus } from "./agenda-meetings";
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
  active,
  pendingChanges,
  onStatus,
  onUpdated,
  onBusy,
}: {
  connector: ExternalConnector;
  active: boolean;
  pendingChanges: boolean;
  onStatus: (value: ConnectionStatus) => void;
  onUpdated: () => void;
  onBusy: (value: boolean) => void;
}) {
  const meta = CONNECTOR_META[connector];
  const fields = FIELDS[connector];
  const help = HELP[connector];

  const [connection, setConnection] = useState<Connection | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [managed, setManaged] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  function setBusy(value: boolean) {
    setPending(value);
    onBusy(value);
  }
  const [message, setMessage] = useState<{
    kind: "ok" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      const res = await fetch(`/api/settings/${connector}`, { signal: controller.signal }).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) as {
        connection: Connection | null; managedAvailable?: boolean;
      } | null : null;
      if (controller.signal.aborted) return;
      setLoading(false);
      if (!data) {
        onStatus({ connector, state: "unavailable" });
        setMessage({ kind: "error", text: "Não foi possível consultar a conexão." });
        return;
      }
      setManaged(Boolean(data.managedAvailable));
      setConnection(data.connection);
      onStatus({ connector, state: data.connection?.status ?? "disconnected",
        primary: data.connection?.fields.calendarId === "primary" });
      if (data.connection) setValues({ ...data.connection.fields });
    })();
    return () => controller.abort();
  }, [connector, onStatus, attempt]);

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
    if (!res?.ok) {
      setBusy(false);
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
      setBusy(false);
      setMessage({ kind: "ok", text: "Conexão bem-sucedida" });
      return;
    }
    const data = (await res.json().catch(() => null)) as { connection: Connection } | null;
    setBusy(false);
    if (!data?.connection) return setMessage({ kind: "error", text: "Não foi possível confirmar a conexão." });
    setConnection(data.connection);
    setValues({ ...data.connection.fields });
    onStatus({ connector, state: data.connection.status, primary: data.connection.fields.calendarId === "primary" });
    onUpdated();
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
    setConfirming(false);
    if(!res?.ok){setMessage({kind:"error",text:"Falha ao desconectar a conta."});return;}
    setConnection(null);
    onStatus({ connector, state: "disconnected" });
    onUpdated();
    setValues({});
    setMessage({ kind: "ok", text: "Conta desconectada. Escolha outra sala ou conecte a conta novamente." });
  }

  return (
    <AgendaPanel icon={Cable} title={connector === "google" ? "Google Agenda e Meet" : "Conexão com o Zoom"}
      action={connection?.status === "connected" && <span className="text-xs font-semibold text-brand-text">Conta conectada</span>}>
      <div className="space-y-3 p-4">
        {loading ? <p role="status" className="text-sm text-text-2">Consultando conexão…</p> : <fieldset disabled={busy} className="min-w-0 space-y-3">
        <p className="text-xs leading-relaxed text-text-2">{connector === "google"
          ? "O calendário conectado verifica conflitos e gera links do Meet."
          : help.title + "."} As credenciais são salvas separadamente.</p>
        {connector==="google" && <>
          {connection?.status==="connected" && <p className="text-sm">Agenda conectada · {connection.fields.calendarId==="primary"?"Agenda principal":connection.fields.calendarId}</p>}
          {connection?.status==="error" && <p role="alert">Reconecte sua agenda para voltar a gerar links do Meet.</p>}
          {pendingChanges && <p role="status" className="text-sm">Salve as alterações da Agenda antes de abrir a autorização do Google.</p>}
          <div className="flex flex-wrap gap-2"><Button disabled={busy||!managed||pendingChanges} onClick={()=>void authorizeGoogle(true)}>{connection?"Trocar conta":"Conectar Google Agenda"}</Button>
            {connection && <Button variant="outline" disabled={busy} onClick={()=>setConfirming(true)}>Desconectar</Button>}</div>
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
          {connector==="google" && <Button disabled={busy||pendingChanges||!values.clientId||!values.clientSecret} onClick={()=>void authorizeGoogle()}>Autorizar no Google</Button>}
          <Button variant="outline" onClick={() => submit("test")} disabled={busy}>
            Testar
          </Button>
          <Button onClick={() => submit("save")} disabled={busy}>
            {connection ? "Atualizar conexão" : "Salvar conexão"}
          </Button>
          {connection && connector!=="google" && (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={busy}
              className="text-sm text-text-3 hover:text-foreground"
            >
              Desconectar
            </button>
          )}
        </div>
        </>}
        </fieldset>}
          {message && (
            <span role={message.kind === "ok" ? "status" : "alert"}
              className={
                message.kind === "ok"
                  ? "text-sm text-brand-text"
                  : "text-sm text-destructive"
              }
            >
              {message.text}
            </span>
          )}
        {message?.kind === "error" && !connection && <Button variant="outline" onClick={() => {
          setMessage(null); setLoading(true); setAttempt(n => n + 1);
        }}>Consultar conexão novamente</Button>}
      </div>
      {confirming && <CrmDialog title="Desconectar conta?" icon={Unplug} confirmation="warning"
        busy={busy} onClose={() => setConfirming(false)}
        footer={<>
          <Button variant="outline" disabled={busy} onClick={() => setConfirming(false)}>Cancelar</Button>
          <Button disabled={busy} onClick={() => void disconnect()}>Desconectar</Button>
        </>}>
        A desconexão é imediata. Novas reuniões deixarão de gerar links pelo {connector === "google" ? "Google Meet" : "Zoom"}.
        {active && connector === "google" && <p className="mt-2 font-semibold">A consulta de horários ficará indisponível até você reconectar a conta ou salvar outra sala. Para evitar a interrupção, mude a sala antes de desconectar.</p>}
      </CrmDialog>}
    </AgendaPanel>
  );
}
