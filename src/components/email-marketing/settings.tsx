"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CircleCheck,
  Clock3,
  Copy,
  KeyRound,
  Mail,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { MailSettings } from "@/lib/email-marketing/campaign";
import { api } from "./client";

type Props = {
  settings: MailSettings;
  canConfigure: boolean;
  onSaved: (settings: MailSettings) => void;
  onAudience: () => void;
  onClose: () => void;
};
type Records = Record<"SPF" | "DKIM" | "DMARC", "Encontrado" | "Ausente" | "Indisponível">;
type Mode = "keep" | "system" | "custom";
function failure(e: unknown) {
  return e instanceof Error ? e.message : "Não foi possível concluir a operação.";
}

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="row">
      <label className="field fill">
        {label}
        <input
          readOnly
          value={value}
          autoComplete="off"
          spellCheck={false}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      <button
        type="button"
        className="act small"
        disabled={!value}
        onClick={async (e) => {
          const input = e.currentTarget.parentElement?.querySelector("input");
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
          } catch {
            input?.focus();
            input?.select();
          }
        }}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}

export function EmailSettings({ settings: s, canConfigure, onSaved, onAudience, onClose }: Props) {
  const [mode, setMode] = useState<Mode>(s.dedicated ? "keep" : "system");
  const [address, setAddress] = useState(s.dedicated ? s.fromEmail : "");
  const [selector, setSelector] = useState(s.selector);
  const [transportSecurity, setSecurity] = useState("starttls");
  const [port, setPort] = useState("587");
  const [busy, setBusy] = useState<"save" | "dns" | "rotate" | null>(null);
  const [dns, setDns] = useState<Records>(),
    [error, setError] = useState("");
  const [generation, setGeneration] = useState(false),
    [key, setKey] = useState("");
  const [callbackError, setCallbackError] = useState(""),
    [dnsError, setDnsError] = useState("");
  const from = mode === "custom" ? address : mode === "keep" ? s.fromEmail : s.systemEmail;
  const domain = from.split("@")[1]?.trim().toLowerCase();
  const savedDomain = domain === s.fromEmail.split("@")[1]?.toLowerCase() && selector.trim() === s.selector;
  const endpoint =
    (typeof window !== "undefined" ? window.location.origin : "") + "/api/email-marketing/events";

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canConfigure || busy) return;
    const fd = new FormData(e.currentTarget);
    const field = (k: string) => String(fd.get(k) ?? "").trim();
    const replyTo = field("reply");
    const enabled = fd.has("enabled");
    if (!field("sender")) {
      setError("Informe o nome do remetente.");
      return;
    }
    if (enabled && !from) {
      setError("Configure o SMTP para habilitar campanhas.");
      return;
    }
    const transport =
      mode === "custom"
        ? {
            host: field("host"),
            port: Number(port),
            security: transportSecurity,
            enabled: true,
            username: field("username"),
            password: String(fd.get("password") ?? ""),
            fromEmail: address.trim(),
            replyTo,
          }
        : mode;
    if (typeof transport !== "string" && !!transport.username !== !!transport.password) {
      setError("Para usar autenticação, preencha usuário e senha do SMTP.");
      return;
    }
    setBusy("save");
    setError("");
    try {
      const next = await api<MailSettings>({
        op: "configure",
        config: {
          sender: field("sender"),
          replyTo,
          enabled,
          selector: selector.trim(),
          transport,
          dailyLimit: Number(fd.get("daily")),
          intervalDays: Number(fd.get("cap")),
        },
      });
      onSaved(next);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(null);
    }
  }

  async function checkDomain() {
    if (!canConfigure || busy || !savedDomain || !domain) return;
    setBusy("dns");
    setDns(undefined);
    setDnsError("");
    try {
      setDns(await api<Records>({ op: "dns" }));
    } catch (e) {
      setDnsError(failure(e));
    } finally {
      setBusy(null);
    }
  }
  async function rotate() {
    if (!canConfigure || busy || !generation) return;
    setCallbackError("");
    setBusy("rotate");
    try {
      const result = await api<{ token: string }>({ op: "rotate" });
      setKey(result.token);
      setGeneration(false);
    } catch (e) {
      setCallbackError(failure(e));
    } finally {
      setBusy(null);
    }
  }
  function leave(audience = false) {
    if (busy) return;
    if (key) onSaved({ ...s, callback: true });
    if (audience) onAudience();
    else if (!key) onClose();
  }
  return (
    <CrmDialog
      title="Configurações de e-mail marketing"
      icon={Settings2}
      busy={!!busy}
      onClose={() => leave()}
    >
      <form id="cmSettings" className="stack" autoComplete="off" onSubmit={save}>
        {!canConfigure && (
          <p className="hint">
            Seu perfil permite consultar os ajustes. Peça a um administrador para alterá-los.
          </p>
        )}
        <fieldset className="stack" disabled={!canConfigure || !!busy}>
          <h3 className="row">
            <Mail size={18} />
            Identidade de envio
          </h3>
          <label className="field">
            Servidor de envio
            <select value={mode} onChange={(e) => setMode(e.target.value as Mode)}>
              {s.dedicated && <option value="keep">Manter SMTP exclusivo de marketing</option>}
              <option value="system">Usar o SMTP do CRM</option>
              <option value="custom">
                {s.dedicated ? "Substituir" : "Configurar"} SMTP exclusivo de marketing
              </option>
            </select>
          </label>
          {mode === "system" && s.dedicated && (
            <div className="hint">
              Ao salvar, a conexão exclusiva de marketing será substituída pela conexão do CRM.
            </div>
          )}
          {mode === "system" && !s.systemEmail && (
            <p className="sub">
              O SMTP do CRM está desativado.{" "}
              {canConfigure && (
                <Link href="/settings/smtp" className="textAction">
                  Configurar SMTP do CRM <ArrowRight size={14} />
                </Link>
              )}
            </p>
          )}
          {mode === "custom" && (
            <section className="cmAuth">
              <label className="field">
                Servidor SMTP
                <input
                  name="host"
                  required
                  maxLength={253}
                  placeholder="smtp.exemplo.com.br"
                  pattern="[a-zA-Z0-9]+([.\-][a-zA-Z0-9]+)*"
                />
              </label>
              <div className="cmPair">
                <label className="field">
                  Segurança
                  <select
                    value={transportSecurity}
                    onChange={(e) => {
                      setSecurity(e.target.value);
                      setPort(e.target.value === "tls" ? "465" : "587");
                    }}
                  >
                    <option value="starttls">STARTTLS</option>
                    <option value="tls">TLS</option>
                  </select>
                </label>
                <label className="field">
                  Porta
                  <input
                    type="number"
                    required
                    min={1}
                    max={65535}
                    value={port}
                    onChange={(e) => setPort(e.target.value)}
                  />
                </label>
              </div>
              <div className="cmPair">
                <label className="field">
                  Usuário SMTP
                  <input name="username" autoComplete="off" maxLength={320} />
                </label>
                <label className="field">
                  Senha SMTP
                  <input name="password" type="password" autoComplete="new-password" maxLength={4096} />
                </label>
              </div>
              <p className="sub">
                Esta conexão atende somente as campanhas. O CRM mantém a conexão de acesso e recuperação de
                senha.
              </p>
            </section>
          )}
          <div className="cmPair">
            <label className="field">
              Nome do remetente
              <input name="sender" required maxLength={100} defaultValue={s.sender} />
            </label>
            <label className="field">
              E-mail do remetente
              <input
                name="address"
                type="email"
                required={mode === "custom"}
                maxLength={254}
                value={from}
                placeholder={mode === "custom" ? "contato@empresa.com.br" : "SMTP indisponível"}
                readOnly={mode !== "custom"}
                onChange={(e) => setAddress(e.target.value)}
              />
            </label>
          </div>
          <label className="field">
            Endereço para respostas
            <input
              name="reply"
              type="email"
              maxLength={254}
              defaultValue={s.replyTo}
              placeholder="Usar o e-mail do remetente"
            />
          </label>
          <section className="cmAuth">
            <div className="between wrap">
              <h4 className="row">
                <ShieldCheck size={17} />
                {domain || "Domínio do remetente"}
              </h4>
              {canConfigure && (
                <button
                  type="button"
                  className="act small"
                  disabled={!savedDomain || !domain}
                  onClick={checkDomain}
                >
                  <RefreshCw size={14} />
                  {busy === "dns" ? "Verificando…" : "Verificar DNS"}
                </button>
              )}
            </div>
            <div className="cmDns" aria-live="polite">
              {(["SPF", "DKIM", "DMARC"] as const).map((k) => {
                const result = savedDomain ? dns?.[k] : undefined;
                const found = result === "Encontrado";
                return (
                  <span className={"badge " + (found ? "" : result ? "amber" : "gray")} key={k}>
                    {found ? <CircleCheck size={14} /> : <Clock3 size={14} />}
                    {k} · {result || "Pendente"}
                  </span>
                );
              })}
            </div>
            {dnsError && (
              <p role="alert" className="sub">
                {dnsError}
              </p>
            )}
            <details>
              <summary className="textAction">Seletor DKIM · {selector || "Informar"}</summary>
              <label className="field">
                Seletor fornecido pelo serviço de envio
                <input
                  value={selector}
                  onChange={(e) => setSelector(e.target.value)}
                  onInvalid={(e) => {
                    const section = e.currentTarget.closest("details");
                    if (section) section.open = true;
                  }}
                  required
                  maxLength={63}
                  pattern="[A-Za-z0-9_\-]+"
                />
              </label>
            </details>
            <p className="sub">
              {savedDomain && domain
                ? "A consulta identifica os registros publicados. Confira a assinatura das mensagens no seu provedor."
                : "Salve o remetente e o seletor DKIM antes de verificar o domínio."}
            </p>
          </section>
          <h3 className="row">
            <Settings2 size={18} />
            Limites de envio
          </h3>
          <div className="cmPair">
            <label className="field">
              E-mails por dia
              <input name="daily" type="number" min={1} max={100000} required defaultValue={s.dailyLimit} />
            </label>
            <label className="field">
              Intervalo por contato em dias
              <input name="cap" type="number" min={0} max={365} required defaultValue={s.intervalDays} />
            </label>
          </div>
          <label className="row">
            <input name="enabled" type="checkbox" defaultChecked={s.enabled} /> Habilitar envio de campanhas
          </label>
        </fieldset>
        <div className="cmPermissions between wrap">
          <p className="sub">Apenas contatos autorizados podem receber campanhas.</p>
          <button type="button" className="textAction" disabled={!!busy} onClick={() => leave(true)}>
            Ver autorizações <ArrowRight size={15} />
          </button>
        </div>
        {canConfigure && (
          <details>
            <summary className="textAction">
              <Webhook size={16} /> Eventos do provedor · {key || s.callback ? "Chave ativa" : "Configurar"}
            </summary>
            <div className="cmAuth mt-3">
              <CopyField label="Endereço para receber eventos" value={endpoint} />
              <p className="sub">
                Envie um POST JSON com o cabeçalho <code>Authorization: Bearer &lt;chave&gt;</code>. Use o
                identificador recebido no cabeçalho <code>X-WordPane-Delivery</code> de cada e-mail.
              </p>
              <code className="sub">{'{"id":"<UUID do envio>","event":"delivered"}'}</code>
              <p className="sub">
                Eventos aceitos são <code>delivered</code> (entrega), <code>bounce</code> (devolução),{" "}
                <code>complaint</code> (reclamação) e <code>unsubscribe</code> (descadastro). Os três últimos
                impedem novos envios.
              </p>
              {key ? (
                <>
                  <b className="sub">Guarde esta chave agora. Ela só aparece nesta janela.</b>
                  <CopyField label="Chave de eventos" value={key} />
                </>
              ) : generation ? (
                <>
                  <span className="sub" role="alert">
                    {s.callback
                      ? "A chave anterior será invalidada imediatamente. Atualize a integração após a troca. "
                      : ""}
                    A nova chave só será exibida uma vez.
                  </span>
                  <div className="row wrap">
                    <button type="button" className="act small green" disabled={!!busy} onClick={rotate}>
                      Confirmar geração
                    </button>
                    <button
                      type="button"
                      className="act small"
                      disabled={!!busy}
                      onClick={() => {
                        setGeneration(false);
                        setCallbackError("");
                      }}
                    >
                      Cancelar
                    </button>
                  </div>
                </>
              ) : (
                <button
                  type="button"
                  className="act small"
                  disabled={!!busy}
                  onClick={() => setGeneration(true)}
                >
                  <KeyRound size={14} />
                  {s.callback ? "Substituir chave de eventos" : "Gerar chave de eventos"}
                </button>
              )}
              {callbackError && (
                <p role="alert" className="sub">
                  {callbackError}
                </p>
              )}
            </div>
          </details>
        )}
        {error && (
          <p role="alert" className="hint">
            {error}
          </p>
        )}
        <div className="row cmSave">
          <button type="button" className="act" disabled={!!busy} onClick={() => leave()}>
            {canConfigure && !key ? "Cancelar" : "Fechar"}
          </button>
          {canConfigure && (
            <button type="submit" className="act green" disabled={!!busy}>
              <Check size={16} />
              {busy === "save" ? "Salvando…" : "Salvar ajustes"}
            </button>
          )}
        </div>
      </form>
    </CrmDialog>
  );
}
