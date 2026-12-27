"use client";
import { ConnectionPanel, Fact } from "./connection-panel";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, Info, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmbeddedSignup } from "./embedded-signup";
import { EntregasCard } from "./entregas-card";

type Connection = {
  wabaId: string;
  messagingAccountId: string | null;
  phoneNumberId: string;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  status: "connected" | "reconnect_required";
  tokenLast4: string;
};

type WebhookInfo = {
  url: string;
  verifyToken: string;
  isHttps: boolean;
  signatureLayer: boolean;
};

/** Lo que devuelve el registro del webhook en Meta (al guardar o a demanda). */
type WebhookRegistration =
  | { ok: true; appWithoutWebhook: boolean; messagingAccount?: MessagingAccountRegistration }
  | { ok: true; skipped: "waba_override"; host: string }
  | { ok: false; message: string };

/** 065 — El registro en la Cuenta de mensajes, aparte del del número. */
type MessagingAccountRegistration =
  { ok: true; skipped?: "override_ajeno"; host?: string } | { ok: false; message: string };

/**
 * El último registro, y desde dónde se pidió. Uno solo para las dos tarjetas:
 * con uno por tarjeta, guardar con un token sin permiso dejaba el «registrado»
 * de un clic anterior al lado del aviso nuevo.
 */
type LastRegistration = {
  result: WebhookRegistration;
  from: "save" | "button" | "embedded";
};

export function WhatsappWizard({ onChange }: { onChange?: () => void }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [webhook, setWebhook] = useState<WebhookInfo | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [registration, setRegistration] = useState<LastRegistration | null>(null);

  const refetch = useCallback(async () => {
    const [c, w] = await Promise.all([
      fetch("/api/settings/whatsapp").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/settings/webhook").then((r) => (r.ok ? r.json() : null)),
    ]).catch(() => [null, null]);
    if (c) setConnection(c.connection);
    if (w) setWebhook(w);
    setLoaded(true);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  if (!loaded) {
    return <p className="text-sm text-muted-foreground">Carregando…</p>;
  }

  return (
    <div className="space-y-4">
      {connection?.status === "reconnect_required" && (
        <div className="flex flex-wrap items-start gap-2 rounded-lg border border-danger-soft bg-danger-tint p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          <div className="min-w-[12rem] flex-1">
            <p className="font-medium text-danger-text">O token do WhatsApp expirou ou foi revogado.</p>
            <p className="text-danger-text opacity-80">
              Os envios estão pausados. Cole um novo token abaixo e teste a conexão.
            </p>
          </div>
          <Desconectar
            onHecho={() => {
              setRegistration(null);
              void refetch();
            }}
          />
        </div>
      )}

      {connection && connection.status === "connected" && (
        <ConnectionPanel
          channel="whatsapp"
          name={connection.verifiedName || "WhatsApp oficial"}
          badge={<Badge variant="success">Conectado</Badge>}
          info={
            <>
              <Fact label="Número">{connection.displayPhoneNumber ?? connection.phoneNumberId}</Fact>
              <Fact label="Conexão">Meta</Fact>
            </>
          }
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Fact label="WABA ID">•••• {connection.wabaId.slice(-4)}</Fact>
            <Fact label="Phone Number ID">•••• {connection.phoneNumberId.slice(-4)}</Fact>
            <Fact label="Token de acesso">•••• {connection.tokenLast4}</Fact>
          </div>
          <div className="mt-4 flex justify-end">
            <Desconectar
              onHecho={() => {
                setRegistration(null);
                void refetch();
              }}
            />
          </div>
        </ConnectionPanel>
      )}

      {/* 066 — La conexión oficial con Meta. Sin la app configurada en la
          instancia no se dibuja y queda solo el alta manual de abajo. */}
      <EmbeddedSignup
        onConnected={(r) => {
          setRegistration({ result: r.webhook as WebhookRegistration, from: "embedded" });
          void refetch();
          onChange?.();
        }}
      />
      {registration?.from === "embedded" && (
        <RegistrationNotice registration={registration.result} afterSave />
      )}

      <details
        open={connection?.status !== "connected" || registration?.from === "save"}
        className="rounded-2xl border bg-card p-4"
      >
        <summary className="cursor-pointer font-semibold">Configuração manual</summary>
        <div className="mt-4">
          <ConnectForm
            // 066 — Se rehace si la conexión cambia por «Conectar con Meta»:
            // los campos toman los IDs nuevos.
            key={connection?.phoneNumberId ?? "sin-conexion"}
            existing={connection}
            registration={registration?.from === "save" ? registration.result : null}
            onRegistration={(result) => setRegistration(result ? { result, from: "save" } : null)}
            onSaved={() => { void refetch(); onChange?.(); }}
          />
        </div>
      </details>
      {webhook && (
        <details
          className="rounded-2xl border bg-card p-4"
          open={!connection || registration?.result.ok === false}
        >
          <summary className="cursor-pointer font-semibold">Webhook do WhatsApp</summary>
          <div className="mt-4">
            <WebhookCard
              webhook={webhook}
              connection={connection}
              registration={registration?.from === "button" ? registration.result : null}
              onRegistration={(result) => setRegistration(result ? { result, from: "button" } : null)}
            />
          </div>
        </details>
      )}

      {/* 047 — Lo que llegó y no pudo entrar a la bandeja. */}
      {connection && <EntregasCard />}
    </div>
  );
}

/**
 * Soltar el número.
 *
 * Pide confirmación porque corta la entrada y la salida de mensajes al
 * instante — no es un ajuste, es apagar el canal. Lo que NO hace es borrar la
 * bandeja, y el aviso lo dice: sin eso, nadie se atreve a tocarlo.
 */
function Desconectar({ onHecho }: { onHecho: () => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const [yendo, setYendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function desconectar() {
    setYendo(true);
    setError(null);
    try {
      const res = await fetch("/api/settings/whatsapp", { method: "DELETE" });
      if (res.ok) {
        setConfirmando(false);
        onHecho();
      } else {
        const data = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        setError(data?.error?.message ?? "Não foi possível desconectar o número.");
      }
    } catch {
      setError("Sem conexão com o servidor.");
    } finally {
      setYendo(false);
    }
  }

  if (!confirmando) {
    return (
      <Button variant="outline" size="sm" onClick={() => setConfirmando(true)}>
        Desligar
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-muted-foreground">
        O envio e o recebimento serão interrompidos. As conversas serão preservadas.
      </span>
      <Button variant="outline" size="sm" disabled={yendo} onClick={() => setConfirmando(false)}>
        Cancelar
      </Button>
      <Button variant="destructive" size="sm" disabled={yendo} onClick={() => void desconectar()}>
        {yendo ? "Desconectando…" : "Sim, desconectar"}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}

function ConnectForm({
  existing,
  registration,
  onRegistration,
  onSaved,
}: {
  existing: Connection | null;
  registration: WebhookRegistration | null;
  onRegistration: (result: WebhookRegistration | null) => void;
  onSaved: () => void;
}) {
  const [wabaId, setWabaId] = useState(existing?.wabaId ?? "");
  const [messagingAccountId, setMessagingAccountId] = useState(existing?.messagingAccountId ?? "");
  const [phoneNumberId, setPhoneNumberId] = useState(existing?.phoneNumberId ?? "");
  const [token, setToken] = useState("");
  const [testResult, setTestResult] = useState<
    { ok: true; display: string } | { ok: false; message: string } | null
  >(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const canTest = wabaId.trim() && phoneNumberId.trim() && token.trim();

  async function test() {
    setTesting(true);
    setTestResult(null);
    const res = await fetch("/api/settings/whatsapp/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ phoneNumberId, token }),
    }).catch(() => null);
    setTesting(false);
    if (!res) {
      setTestResult({ ok: false, message: "Sem conexão com o servidor" });
      return;
    }
    const data = (await res.json().catch(() => null)) as {
      displayPhoneNumber?: string;
      error?: { message?: string };
    } | null;
    if (res.ok && data?.displayPhoneNumber) {
      setTestResult({ ok: true, display: data.displayPhoneNumber });
    } else {
      setTestResult({
        ok: false,
        message: data?.error?.message ?? "Falha na validação",
      });
    }
  }

  async function save() {
    setSaving(true);
    setSaveError(null);
    onRegistration(null);
    const res = await fetch("/api/settings/whatsapp", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        wabaId,
        phoneNumberId,
        token,
        // 065 — Vacía con una guardada = quitarla; vacía sin guardada = que
        // el servidor intente descubrirla.
        ...(messagingAccountId.trim() || existing?.messagingAccountId
          ? { messagingAccountId: messagingAccountId.trim() }
          : {}),
      }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setSaveError(data?.error?.message ?? "Não foi possível salvar a conexão");
      return;
    }
    const saved = (await res.json().catch(() => null)) as {
      webhook?: WebhookRegistration;
    } | null;
    onRegistration(saved?.webhook ?? null);
    setToken("");
    setTestResult(null);
    onSaved();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {existing ? "Reconectar ou atualizar número" : "Conectar seu número do WhatsApp"}
        </CardTitle>
        <CardDescription>
          Informe as credenciais da API oficial do WhatsApp. O CRM valida o token com a Meta, salva-o
          criptografado e registra o webhook.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 rounded-md border bg-background p-4 text-sm">
          <p className="font-medium">Onde encontro o token?</p>
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-md border p-3">
              <p className="mb-1 font-medium text-primary">Modo direto</p>
              <p className="text-muted-foreground">
                A empresa tem um aplicativo próprio em{" "}
                <span className="text-foreground">developers.facebook.com</span>: use um token de{" "}
                <span className="text-foreground">usuário do sistema</span> com permissões do WhatsApp.
                Configure também o App Secret para validar a assinatura do webhook.
              </p>
            </div>
            <div className="rounded-md border p-3">
              <p className="mb-1 font-medium text-primary">Modo agência (Tech Provider)</p>
              <p className="text-muted-foreground">
                Sua agência executa o Embedded Signup e fornece o token do cliente. Ao salvar, o webhook será
                registrado para o número (
                <span className="text-foreground">configuração específica do número</span>). Se a agência já
                encaminha a conta para o próprio sistema, o roteamento será preservado.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="waba-id">WABA ID</Label>
            <Input
              id="waba-id"
              placeholder="ID da conta do WhatsApp Business"
              value={wabaId}
              onChange={(e) => setWabaId(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone-number-id">Phone Number ID</Label>
            <Input
              id="phone-number-id"
              placeholder="ID do número de telefone"
              value={phoneNumberId}
              onChange={(e) => setPhoneNumberId(e.target.value)}
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="messaging-account-id">
            ID da conta de mensagens <span className="font-normal text-muted-foreground">(recomendado)</span>
          </Label>
          <Input
            id="messaging-account-id"
            inputMode="numeric"
            placeholder="Configurações do negócio › Contas › Contas de mensagens"
            value={messagingAccountId}
            onChange={(e) => setMessagingAccountId(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            A Meta pode usar uma conta de mensagens separada da conta do número. Informe o ID dessa conta se
            ela estiver disponível no seu portfólio.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="token">Token de acesso</Label>
          <Input
            id="token"
            type="password"
            placeholder={
              existing ? `Salvo (…${existing.tokenLast4}) — cole um novo token para substituí-lo` : "EAAG…"
            }
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setTestResult(null);
            }}
          />
        </div>

        {testResult && (
          <p className={`text-sm ${testResult.ok ? "text-success" : "text-destructive"}`}>
            {testResult.ok
              ? `✓ Token válido para ${testResult.display}. Você já pode salvar.`
              : testResult.message}
          </p>
        )}
        {saveError && <p className="text-sm text-destructive">{saveError}</p>}
        {registration && <RegistrationNotice registration={registration} afterSave />}

        <div className="flex gap-2">
          <Button variant="outline" disabled={!canTest || testing} onClick={() => void test()}>
            {testing ? "Testando…" : "Testar conexão"}
          </Button>
          <Button disabled={!testResult?.ok || saving} onClick={() => void save()}>
            {saving ? "Salvando…" : "Salvar conexão"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * El resultado de registrar el webhook en Meta, en palabras de quien lo lee.
 *
 * Un fallo aquí NO deshace el guardado: el token es válido y la conexión
 * envía. Por eso el aviso es de advertencia, no de error, y dice qué hacer.
 */
function RegistrationNotice({
  registration,
  afterSave = false,
}: {
  registration: WebhookRegistration;
  afterSave?: boolean;
}) {
  if (registration.ok && "messagingAccount" in registration && registration.messagingAccount) {
    const { messagingAccount, ...delNumero } = registration;
    return (
      <div className="space-y-2">
        <RegistrationNotice registration={delNumero} afterSave={afterSave} />
        <MessagingAccountNotice result={messagingAccount} />
      </div>
    );
  }
  if (registration.ok && "skipped" in registration) {
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Sua conta do WhatsApp já encaminha os webhooks para{" "}
          <span className="text-foreground">{registration.host}</span> . O roteamento atual foi mantido. As
          mensagens continuam chegando ao serviço configurado.
        </span>
      </p>
    );
  }
  if (registration.ok && !registration.appWithoutWebhook) {
    return (
      <p className="flex items-start gap-2 text-sm text-success">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        Webhook registrado na Meta. As mensagens deste número serão recebidas pelo CRM.
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-xs text-warning-text">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        {registration.ok ? (
          <>
            O webhook foi registrado para o número. Se as mensagens ainda não chegam, configure também o
            webhook do aplicativo no painel da Meta <code>messages</code>. Esta configuração é feita uma vez
            por aplicativo.
          </>
        ) : (
          <>
            {afterSave ? "A conexão foi salva, mas não" : "Não"} foi possível registrar o webhook na Meta.{" "}
            {registration.message} Clique em Registrar na Meta para tentar novamente ou informe a URL e o
            token de verificação manualmente.
          </>
        )}
      </span>
    </p>
  );
}

/** 065 — Cómo quedó el webhook en la Cuenta de mensajes del split de 2026. */
function MessagingAccountNotice({ result }: { result: MessagingAccountRegistration }) {
  if (result.ok && result.skipped) {
    return (
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Sua conta de mensagens já encaminha os webhooks para{" "}
          <span className="text-foreground">{result.host}</span>. O destino foi mantido.
        </span>
      </p>
    );
  }
  if (result.ok) {
    return (
      <p className="flex items-start gap-2 text-sm text-success">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        Webhook também registrado na conta de mensagens.
      </p>
    );
  }
  return (
    <p className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-xs text-warning-text">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        {result.message} Em contas separadas pela Meta, a entrega dos eventos também pode depender dessa
        inscrição.
      </span>
    </p>
  );
}

function WebhookCard({
  webhook,
  connection,
  registration,
  onRegistration,
}: {
  webhook: WebhookInfo;
  connection: Connection | null;
  registration: WebhookRegistration | null;
  onRegistration: (result: WebhookRegistration | null) => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const [recoveringHost, setRecoveringHost] = useState<string | null>(null);
  const canRegister = connection?.status === "connected";

  async function register(recuperar = false) {
    setRecoveringHost(null);
    setRegistering(true);
    onRegistration(null);
    const res = await fetch("/api/settings/webhook", {
      method: "POST",
      ...(recuperar
        ? { headers: { "content-type": "application/json" }, body: JSON.stringify({ recuperar: true }) }
        : {}),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as
      (WebhookRegistration & { error?: { message?: string } }) | null;
    setRegistering(false);
    if (res?.ok && data?.ok) {
      onRegistration(data);
    } else {
      onRegistration({
        ok: false,
        message: data?.error?.message ?? "Sem conexão com o servidor.",
      });
    }
  }

  function copy(text: string, which: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Webhook do WhatsApp</CardTitle>
        <CardDescription>
          Ao salvar a conexão, o CRM registra esta URL no número. Se necessário, use os controles abaixo para
          revisar ou reparar o webhook.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {canRegister && (
          <div className="space-y-2">
            <Button variant="outline" size="sm" disabled={registering} onClick={() => void register(false)}>
              {registering ? "Registrando…" : "Registrar na Meta"}
            </Button>
            {registration && <RegistrationNotice registration={registration} />}
            {/* 035 — Quien venía con Nea 1.x delante del CRM: el webhook vive en
                un override ajeno de la WABA y el registro normal lo respeta. */}
            {registration?.ok && "skipped" in registration && (
              <Button
                variant="outline"
                size="sm"
                disabled={registering}
                onClick={() => setRecoveringHost(registration.host)}
              >
                Recuperar webhook
              </Button>
            )}
          </div>
        )}
        {!webhook.isHttps && (
          <p className="flex items-start gap-2 rounded-md border border-warning-soft bg-warning-tint p-3 text-xs text-warning-text">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />A Meta exige HTTPS para webhooks.
            Configure APP_BASE_URL com a URL pública HTTPS do CRM.
          </p>
        )}
        <div className="space-y-1.5">
          <Label>URL do webhook (callback)</Label>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border bg-background px-3 py-2 text-xs">
              {webhook.url}
            </code>
            <Button
              variant="outline"
              size="icon"
              aria-label="Copiar URL"
              onClick={() => copy(webhook.url, "url")}
            >
              <Copy className="h-4 w-4" />
            </Button>
            {copied === "url" && <span className="text-xs text-primary">Copiada ✓</span>}
          </div>
          <p className="text-xs text-muted-foreground">
            A URL contém um token secreto. Proteja-a como uma senha.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label>Token de verificação</Label>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border bg-background px-3 py-2 text-xs">
              {webhook.verifyToken}
            </code>
            <Button
              variant="outline"
              size="icon"
              aria-label="Copiar token de verificação"
              onClick={() => copy(webhook.verifyToken, "vt")}
            >
              <Copy className="h-4 w-4" />
            </Button>
            {copied === "vt" && <span className="text-xs text-primary">Copiado ✓</span>}
          </div>
        </div>
        {webhook.signatureLayer ? (
          <p className="flex items-center gap-2 text-xs text-success">
            <ShieldCheck className="h-4 w-4" /> Assinatura ativa: cada evento é verificado com META_APP_SECRET
            e x-hub-signature-256.
          </p>
        ) : (
          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-4 w-4 shrink-0" /> A URL secreta protege o webhook. Configure
            META_APP_SECRET para verificar também a assinatura dos eventos.
          </p>
        )}
        {recoveringHost && (
          <ConfirmActionDialog
            title="Recuperar o webhook do WhatsApp?"
            icon={AlertTriangle}
            confirmLabel="Recuperar webhook"
            busy={registering}
            onClose={() => setRecoveringHost(null)}
            onConfirm={() => void register(true)}
          >
            As mensagens deste número deixarão de chegar a <strong>{recoveringHost}</strong> e passarão a
            chegar a este CRM.
          </ConfirmActionDialog>
        )}
      </CardContent>
    </Card>
  );
}
