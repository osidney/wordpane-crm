"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  Activity, Check, CircleAlert, CircleCheck, Copy, ExternalLink, Eye, KeyRound, LoaderCircle,
  LockKeyhole, MessagesSquare, Plus, RefreshCw, ShieldCheck, Smartphone, Unplug, UsersRound, Webhook,
} from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { WAME_CHANNELS, type WameChannel, type WameSummary } from "@/lib/wame";
import s from "./wame-panel.module.css";

const channels: Record<WameChannel, { name: string; instruction: string }> = {
  whatsapp: { name: "WhatsApp oficial", instruction: "Autorize o número pela Meta e confirme a modalidade oficial na WAME." },
  instagram: { name: "Instagram Direct", instruction: "Autorize o perfil do Instagram pela Meta no painel WAME." },
  messenger: { name: "Messenger", instruction: "Vincule a página do Facebook pela Meta no painel WAME." },
  telegram: { name: "Telegram", instruction: "Conecte o bot no painel WAME. O token do bot fica lá." },
};

const portal = "https://dash.wame.api.br/";
const date = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
type List = { instances: WameSummary[] };
type Action = "load" | "add" | "check" | "save" | "remove";

class SettingsError extends Error {}
function errorText(error: unknown) {
  return error instanceof SettingsError ? error.message : "Não foi possível concluir a operação. Confira a conexão e tente novamente.";
}

async function request<T>(path = "", method = "GET", body?: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/settings/wame" + path, {
    method, signal, cache: "no-store", redirect: "error",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await res.json();
  if (!res.ok) throw new SettingsError(data?.error?.message || "Não foi possível consultar a WAME.");
  return data;
}

function NewInstance({ busy, onAdd }: { busy: boolean; onAdd: (data: { name: string; key: string }) => void }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const key = String(data.get("key")).trim();
    const name = String(data.get("name")).trim();
    form.querySelector<HTMLInputElement>('[name="key"]')!.value = "";
    onAdd({ name, key });
  }
  return (
    <form className={s.stack} onSubmit={submit} autoComplete="off">
      <div className={s.field}>
        <Label htmlFor="wame-name">Nome da conexão</Label>
        <Input id="wame-name" name="name" placeholder="Ex. Atendimento São Paulo" maxLength={60}
          pattern=".*\S.*" title="Digite o nome da conexão." required disabled={busy} data-dialog-autofocus />
      </div>
      <div className={s.field}>
        <Label htmlFor="wame-key">Chave da instância</Label>
        <Input id="wame-key" name="key" type="password" placeholder="Cole a chave da WAME" required
          autoComplete="off" spellCheck={false} autoCapitalize="none" minLength={8} maxLength={256} disabled={busy} />
        <small className={s.hint}><LockKeyhole size={14} aria-hidden />O CRM guarda a chave criptografada e exibe apenas o final.</small>
      </div>
      <Button disabled={busy} type="submit">
        {busy ? <LoaderCircle size={16} className="animate-spin" /> : <ShieldCheck size={16} />}
        {busy ? "Verificando…" : "Verificar e salvar"}
      </Button>
      <p className={s.caption}>A verificação consulta a WAME. Todos os canais começam desativados.</p>
    </form>
  );
}

function RevealWebhook({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<{ url: string }>("/webhook", "POST", { id }, controller.signal)
      .then(data => setUrl(data.url))
      .catch(err => { if (!controller.signal.aborted) setError(errorText(err)); });
    return () => controller.abort();
  }, [id]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setError("");
    } catch {
      setError("Selecione a URL no campo e copie manualmente.");
    }
  }

  return (
    <CrmDialog title="URL privada do webhook" description={name} icon={Webhook} onClose={onClose}
      footer={<>
        <Button variant="outline" onClick={onClose}>Fechar</Button>
        <Button onClick={copy} disabled={!url}>{copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? "URL copiada" : "Copiar URL"}
        </Button>
      </>}>
      <div className={s.stack}>
        <p>Na instância correspondente da WAME, cadastre esta URL no webhook e escolha o formato Meta com eventos de mensagens e status.</p>
        {url ? (
          <textarea readOnly aria-label="URL privada do webhook" className={s.url} rows={5}
            spellCheck={false} value={url} onFocus={e => e.currentTarget.select()} />
        ) : !error && <p role="status">Carregando URL…</p>}
        {error && <p role="alert" className="text-danger-text">{error}</p>}
        <p className={s.hint}><LockKeyhole size={16} />Use esta URL somente na WAME. Se já houver outro webhook, mantenha o endereço existente e adicione um destino separado.</p>
      </div>
    </CrmDialog>
  );
}

function Diagnostic({ instance }: { instance: WameSummary }) {
  const { connected, blocked, webhook } = instance;
  return (
    <dl className={s.diagnostics}>
      <div>
        <dt><ShieldCheck size={16} /> Instância</dt>
        <dd className={blocked ? "text-danger-text" : "text-success-text"}>{blocked ? "Bloqueada" : "Sem bloqueio"}</dd>
      </div>
      <div>
        <dt><Smartphone size={16} /> Telefone</dt>
        <dd className={connected ? "text-success-text" : "text-warning-text"}>{connected ? "Conectado" : "Desconectado"}</dd>
      </div>
      <div>
        <dt><Webhook size={16} /> Webhook na WAME</dt>
        <dd>{{ enabled: "Ativado", disabled: "Desativado", unknown: "Não informado" }[webhook]}</dd>
      </div>
    </dl>
  );
}

function ChannelOption({ channel, instance, checked, disabled, onChange }: {
  channel: WameChannel;
  instance?: WameSummary;
  checked?: boolean;
  disabled?: boolean;
  onChange?: () => void;
}) {
  const { name, instruction } = channels[channel];
  const active = instance?.enabledChannels.includes(channel);
  const last = instance?.lastInbound[channel];
  const pending = checked !== active;
  const Wrapper = instance ? "label" : "div";
  return (
    <Wrapper className={s.option} data-selected={checked}>
      <span className={s.row}>
        <ChannelBadge channel={channel} className="!size-8 !rounded-[.65rem]" />
        <strong className="min-w-0 flex-1">{name}</strong>
        {instance && <input type="checkbox" aria-label={name} disabled={disabled || (instance.blocked && !active)}
          checked={checked} onChange={onChange} />}
      </span>
      <span className={s.caption}>{instruction}</span>
      {instance && <span className={s.state}>
        {pending ? (
          <Badge variant="warning">{checked ? "Ativar ao salvar" : "Desativar ao salvar"}</Badge>
        ) : !active ? <Badge variant="secondary">Desativado</Badge>
          : instance.blocked ? <Badge variant="destructive">Instância bloqueada</Badge>
          : !last ? <Badge variant="warning">Aguardando mensagem de teste</Badge>
          : <Badge variant="success"><CircleCheck size={13} className="mr-1" />Recebimento confirmado</Badge>}
        {last && <span>Última mensagem em {date(last)}</span>}
      </span>}
    </Wrapper>
  );
}

export function WamePanel({ canManageAccess, initialId = "" }: { canManageAccess: boolean; initialId?: string }) {
  const [instances, setInstances] = useState<WameSummary[] | null>(null);
  const [selected, setSelected] = useState(initialId);
  const [draft, setDraft] = useState<WameChannel[] | null>(null);
  const [dialog, setDialog] = useState<"add" | "review" | "remove" | "webhook" | null>(null);
  const [working, setWorking] = useState<Action | null>("load");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const current = selected ? instances?.find(x => x.id === selected) : instances?.[0];
  const missing = !!selected && !!instances && !current;
  const enabled = current?.enabledChannels ?? [];
  const selection = draft ?? enabled;
  const added = selection.filter(c => !enabled.includes(c));
  const removed = enabled.filter(c => !selection.includes(c));
  const dirty = added.length + removed.length > 0;
  const busy = working !== null;

  useEffect(() => {
    const controller = new AbortController();
    void request<List>("", "GET", undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) setInstances(data.instances); })
      .catch(err => { if (!controller.signal.aborted) setError(errorText(err)); })
      .finally(() => { if (!controller.signal.aborted) setWorking(null); });
    return () => controller.abort();
  }, []);

  function close() {
    setDialog(null);
    setError("");
    setNotice("");
  }

  async function run(action: Action, credentials?: { name: string; key: string }) {
    if (busy) return;
    setWorking(action);
    setError("");
    setNotice("");
    const id = current?.id;
    try {
      const { instances: next } = await (
        action === "add" ? request<List>("", "POST", credentials)
        : action === "save" ? request<List>("", "PATCH", { id, channels: selection })
        : action === "remove" ? request<List>("", "DELETE", { id })
        : action === "check" ? request<List>("/check", "POST", { id })
        : request<List>()
      );
      setInstances(next);
      if (action === "add") {
        const created = next.find(x => !instances?.some(old => old.id === x.id) && x.name === credentials?.name);
        setSelected(created?.id ?? next[0]?.id ?? "");
      } else if (action === "remove") setSelected("");
      setDraft(null);
      setDialog(null);
      setNotice({
        add: "Instância salva. Configure o webhook e escolha os canais que deseja ativar.",
        check: "Diagnóstico atualizado.",
        remove: "Instância desvinculada do CRM.",
        save: added.length ? "Seleção salva. Confira o recebimento em cada canal ativado." : "Canais desativados conforme a seleção.",
        load: "Status dos canais atualizado.",
      }[action]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setWorking(null);
    }
  }

  function toggle(channel: WameChannel) {
    setDraft(WAME_CHANNELS.filter(c => c === channel ? !selection.includes(c) : selection.includes(c)));
    setNotice("");
    setError("");
  }

  const feedback = error
    ? <p role="alert" className={s.error}><CircleAlert size={17} />{error}</p>
    : notice && <p role="status" className={s.success}><CircleCheck size={17} />{notice}</p>;
  const form = <NewInstance busy={busy} onAdd={data => void run("add", data)} />;
  const access = canManageAccess && (
    <Link className={s.access} href="/settings/team/connections">
      <UsersRound size={16} aria-hidden /> Permissões da equipe
    </Link>
  );

  return (
    <div className={s.stack}>
      <PageHeader title="WAME" icon={MessagesSquare} description="Gerencie as instâncias e os canais de atendimento."
        actions={<>
          <a href={portal} rel="noopener noreferrer" target="_blank" className={buttonVariants({ variant: "outline" })}>
            Painel WAME <ExternalLink size={15} aria-hidden />
          </a>
          {current && <Button disabled={busy || dirty} onClick={() => { close(); setDialog("add"); }}>
            <Plus size={16} aria-hidden /> Nova instância
          </Button>}
        </>} />
      {!dialog && feedback}
      {!instances ? (
        busy ? <p role="status" className={s.hint}><LoaderCircle size={17} className="animate-spin" />Carregando instâncias…</p>
          : <Button className="justify-self-start" onClick={() => void run("load")}>Tentar novamente</Button>
      ) : missing ? (
        <Card className={s.panel}>
          <h2 className={s.heading}><CircleAlert />Instância indisponível</h2>
          <p role="alert" className={s.caption}>Esta conexão não está disponível nesta empresa.
            {instances.length > 0 && " Escolha a instância que deseja gerenciar."}</p>
          <div className={s.row}>
            {instances.map(x => (
              <Link key={x.id} className={buttonVariants({ variant: "outline" })}
                href={"/settings/wame?instancia=" + encodeURIComponent(x.id)}>
                {x.name} · •••• {x.last4}
              </Link>
            ))}
            {!instances.length && <Link className={buttonVariants()} href="/settings/wame">Adicionar instância</Link>}
          </div>
        </Card>
      ) : !current ? (
        <div className={s.start}>
          <Card className={s.panel}>
            <h2 className={s.heading}><KeyRound />Adicionar instância</h2>
            <p className={s.caption}>Use uma chave para cada instância. No painel WAME, copie a chave da conexão que deseja cadastrar.</p>
            {form}
          </Card>
          <Card className={s.panel}>
            <h2 className={s.heading}><MessagesSquare />Canais disponíveis</h2>
            <p className={s.caption}>Autorize cada conta na WAME. Depois de salvar a chave, configure o webhook e escolha quais canais receberão mensagens no CRM.</p>
            <div className={s.preview}>
              {WAME_CHANNELS.map(c => <ChannelOption key={c} channel={c} />)}
            </div>
          </Card>
        </div>
      ) : (
        <>
          {instances.length > 1 && (
            <nav className="wp-tabs" aria-label="Instâncias WAME">
              {instances.map(x => <button type="button" key={x.id} aria-pressed={current.id === x.id}
                disabled={busy || dirty} onClick={() => { close(); setDraft(null); setSelected(x.id); }}>
                {x.name} <span className="wp-count">•••• {x.last4}</span>
              </button>)}
            </nav>
          )}
          <Card className={s.panel}>
            <div className={s.between}>
              <div>
                <h2 className={s.heading}><KeyRound />{current.name}</h2>
                <p className={s.caption}>Chave •••• {current.last4} · Verificada em {date(current.checkedAt)}</p>
              </div>
              <Button variant="outline" disabled={busy || dirty} onClick={() => void run("check")}>
                <Activity size={16} />{working === "check" ? "Verificando…" : "Atualizar diagnóstico"}
              </Button>
            </div>
            <Diagnostic instance={current} />
            {current.blocked && <p className={s.error}><CircleAlert size={16} />Resolva o bloqueio na WAME e atualize o diagnóstico antes de ativar novos canais.</p>}
            <div className={s.between}>
              <div className="min-w-0 flex-1 basis-64">
                <h3 className={s.title}>Webhook da instância</h3>
                <p className={s.caption}>Na WAME, cadastre a URL privada no formato Meta para mensagens e status. Preserve os outros webhooks. O diagnóstico não confirma a URL de destino.</p>
              </div>
              <Button variant="outline" disabled={busy} onClick={() => { close(); setDialog("webhook"); }}><Eye size={16} />Revelar URL</Button>
            </div>
          </Card>
          <Card className={s.panel}>
            <div className={s.between}>
              <h2 className={s.heading}><MessagesSquare />Canais da instância <span className="wp-count">{enabled.length} de {WAME_CHANNELS.length}</span></h2>
              <Button variant="outline" disabled={busy || dirty} onClick={() => void run("load")}><RefreshCw size={15}
                className={working === "load" ? "animate-spin" : ""} />Atualizar status</Button>
            </div>
            <p className={s.caption}>Selecione apenas contas autorizadas na WAME. Para evitar mensagens em duplicidade, deixe desmarcadas as contas já conectadas por outro provedor.</p>
            <div className={s.grid}>
              {WAME_CHANNELS.map(c => <ChannelOption key={c} channel={c} instance={current}
                disabled={busy} checked={selection.includes(c)} onChange={() => toggle(c)} />)}
            </div>
            <div className={s.between}>
              <p className={s.caption + " min-w-0 flex-1 basis-64"}>
                {dirty ? "Revise ou descarte as alterações antes de trocar de instância."
                  : "Após ativar, envie uma mensagem de outra conta para cada canal e atualize o status para confirmar o recebimento."}
              </p>
              <div className={s.row}>
                {dirty && <Button variant="outline" disabled={busy} onClick={() => setDraft(null)}>Descartar</Button>}
                <Button disabled={busy || !dirty} onClick={() => { close(); setDialog("review"); }}>Revisar alterações</Button>
              </div>
            </div>
          </Card>
          <div className={s.between}>
            {access}
            <Button disabled={busy || dirty} variant="ghost" className="text-danger-text" onClick={() => { close(); setDialog("remove"); }}>
              <Unplug size={15} />Desvincular instância
            </Button>
          </div>
        </>
      )}
      {!current && instances && access}
      {dialog === "add" && <CrmDialog title="Adicionar instância" icon={KeyRound} onClose={close} busy={busy}>
        <div className={s.stack}>{feedback}{form}</div>
      </CrmDialog>}
      {dialog === "webhook" && current && <RevealWebhook id={current.id} name={current.name} onClose={close} />}
      {current && (dialog === "remove" || dialog === "review") && (
        <CrmDialog icon={dialog === "remove" ? Unplug : MessagesSquare}
          title={dialog === "remove" ? "Desvincular instância?" : "Revisar alterações"}
          confirmation={dialog === "remove" ? "danger" : "warning"}
          subject={current.name + " · •••• " + current.last4} onClose={close} busy={busy}
          footer={<>
            <Button variant="outline" disabled={busy} onClick={close} data-dialog-autofocus>Cancelar</Button>
            {dialog === "remove" ? (
              <Button variant="destructive" disabled={busy} onClick={() => void run("remove")}>{busy ? "Desvinculando…" : "Desvincular"}</Button>
            ) : (
              <Button disabled={busy} onClick={() => void run("save")}>{busy ? "Salvando…" : "Confirmar alterações"}</Button>
            )}
          </>}>
          <div className={s.stack}>
            {dialog === "remove"
              ? <p>Os canais desta instância deixarão de funcionar no CRM. A conta na WAME e as outras conexões serão preservadas. Remova a URL desta instância no painel WAME.</p>
              : <>
                {added.length > 0 && <p><strong>Ativar</strong> · {added.map(c => channels[c].name).join(", ")}</p>}
                {removed.length > 0 && <p><strong>Desativar</strong> · {removed.map(c => channels[c].name).join(", ")}</p>}
                {added.length > 0 && <p>Confirme que essas contas estão autorizadas na WAME e livres de outras conexões no CRM. As mensagens poderão acionar a IA e as automações configuradas.</p>}
                {removed.length > 0 && <p>O CRM deixará de processar mensagens pelos canais desativados desta instância.</p>}
              </>}
            {feedback}
          </div>
        </CrmDialog>
      )}
    </div>
  );
}
