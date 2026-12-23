"use client";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ChevronDown,
  Ellipsis,
  KeyRound,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Unplug,
} from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { UazSyncSettings, SyncMode, modes } from "./uaz-sync-settings";
import styles from "./uazapi.module.css";

type Account = {
  managed?: boolean;
  key: string;
  name: string;
  connected: boolean;
  groupsEnabled: boolean;
  mode: keyof typeof modes;
};
type Configuration = { accounts: Account[]; canManage: boolean };
type Dialog =
  | { type: "add" }
  | { type: "edit" | "disconnect"; account: Account }
  | { type: "qr"; qr: string };
function Mark({ round = false }: { round?: boolean }) {
  return (
    <ChannelBadge
      channel="whatsapp"
      className={styles.mark + (round ? " rounded-full" : " rounded-xl")}
    />
  );
}
export function UazapiSettings() {
  const [cfg, setCfg] = useState<Configuration | null>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string>();
  const [menu, setMenu] = useState<string>();
  const [dialog, setDialog] = useState<Dialog>();
  const [mode, setMode] = useState<keyof typeof modes>("full");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function load() {
    const r = await fetch("/api/settings/uazapi", { cache: "no-store" });
    if (!r.ok) throw new Error("Não foi possível consultar a configuração.");
    setCfg(await r.json());
  }
  useEffect(() => {
    void load().catch((e) => setNotice(e.message));
  }, []);
  function open(next?: Dialog) {
    setNotice("");
    setMenu(undefined);
    setMode("full");
    setDialog(next);
  }
  async function change(method: string, body?: object, key?: string) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setMenu(undefined);
    try {
      const r = await fetch(
        "/api/settings/uazapi" +
          (key ? "?account=" + encodeURIComponent(key) : ""),
        {
          method,
          headers: { "Content-Type": "application/json" },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      const data = await r.json();
      if (!r.ok)
        throw new Error(data.error?.message ?? "Falha na configuração.");
      setDialog(data.qr ? { type: "qr", qr: data.qr } : undefined);
      if (method === "PUT") setQuery("");
      if (method === "DELETE" && expanded === key) setExpanded(undefined);
      await load();
      if (!data.qr)
        setNotice(
          typeof data.groupsEnabled === "boolean"
            ? data.groupsEnabled
              ? "Conversas em grupo ativadas."
              : "Conversas em grupo desativadas."
            : method === "DELETE"
              ? "Conexão removida."
              : data.connected
                ? "WhatsApp conectado."
                : "Vincule o WhatsApp pelo QR Code e verifique a conexão.",
        );
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Falha na configuração.");
    } finally {
      setBusy(false);
    }
  }
  const accounts = cfg?.accounts ?? [];
  const term = query.trim().toLowerCase();
  return (
    <section className={styles.root}>
      <header className={styles.heading}>
        <div className="flex items-center gap-3">
          <Mark />
          <div className="border-l pl-3">
            <h1>Conexões do WhatsApp</h1>
            <p>
              {cfg?.canManage ? "Gerencie" : "Consulte"} as contas conectadas
              via Uazapi.
            </p>
          </div>
        </div>
        {cfg?.canManage && (
          <div className={styles.actions}>
            <Link
              href="/settings/modules/uazapi/catalog"
              className={buttonVariants({ variant: "outline" })}
            >
              <ShoppingBag size={16} />
              Catálogo do WhatsApp
            </Link>
            <Button disabled={busy} onClick={() => open({ type: "add" })}>
              <Plus size={17} />
              Nova conexão
            </Button>
          </div>
        )}
      </header>
      <div className={styles.toolbar}>
        <h2>
          Minhas conexões{" "}
          <span className={styles.count}>{accounts.length}</span>
        </h2>
        <label className={styles.search}>
          <Search size={17} />
          <input
            type="search"
            aria-label="Buscar conexão"
            placeholder="Buscar conexão"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setMenu(undefined);
            }}
          />
        </label>
      </div>
      {notice && !dialog && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {!cfg && !notice && <p>Carregando conexões…</p>}
      {cfg && !accounts.some((a) => a.name.toLowerCase().includes(term)) && (
        <p className={styles.notice}>
          {term ? "Nenhuma conexão encontrada." : "Nenhuma conexão cadastrada."}
        </p>
      )}
      <ul className="grid min-w-0 gap-4">
        {accounts.map((a) => {
          const active = expanded === a.key;
          const action = (action: string) =>
            change("POST", { action, key: a.key });
          return (
            <li
              key={a.key}
              className={styles.card}
              hidden={!a.name.toLowerCase().includes(term)}
            >
              <div className={styles.row}>
                <div className="flex min-w-0 items-center gap-3">
                  <Mark round />
                  <div className="min-w-0">
                    <h3>{a.name}</h3>
                    {a.managed && <small className="block text-muted-foreground">Gerenciado pela WordPane</small>}
                    <span className={styles.status} data-online={a.connected}>
                      {a.connected ? "Conectada" : "Aguardando conexão"}
                    </span>
                  </div>
                </div>
                {cfg?.canManage && (
                  <>
                    <div className={styles.fact}>
                      <small>Sincronização</small>
                      <strong>{modes[a.mode]}</strong>
                    </div>
                    <div className={styles.fact}>
                      <small>Grupos</small>
                      {a.mode === "full" ? (
                        <Switch
                          size="sm"
                          label={"Conversas em grupo de " + a.name}
                          checked={a.groupsEnabled}
                          disabled={busy}
                          onCheckedChange={(enabled) =>
                            void change("POST", {
                              action: "groups",
                              key: a.key,
                              enabled,
                            })
                          }
                        />
                      ) : (
                        <strong>Desativados</strong>
                      )}
                    </div>
                    <div className={styles.actions}>
                      {!a.connected && (
                        <Button
                          disabled={busy}
                          onClick={() => void action("pair")}
                        >
                          <QrCode size={16} />
                          Gerar QR Code
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        disabled={busy}
                        onClick={() => void action("refresh")}
                      >
                        <RefreshCw size={15} />
                        Verificar conexão
                      </Button>
                      <Button
                        variant="outline"
                        aria-expanded={active}
                        aria-controls={"sync-" + a.key}
                        onClick={() => setExpanded(active ? undefined : a.key)}
                      >
                        <SlidersHorizontal size={16} />
                        Configurar
                        <ChevronDown
                          className={active ? "rotate-180" : ""}
                          size={16}
                        />
                      </Button>
                      {a.managed ? (
                        <a href="https://cliente.wordpanecrm.com.br/whatsapp" target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-primary hover:underline">Área de clientes ↗</a>
                      ) : <div
                        className="relative"
                        onBlur={(e) => {
                          if (!e.currentTarget.contains(e.relatedTarget))
                            setMenu(undefined);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Escape") {
                            setMenu(undefined);
                            e.currentTarget.querySelector("button")?.focus();
                          }
                        }}
                      >
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={"Mais ações de " + a.name}
                          aria-expanded={menu === a.key}
                          disabled={busy}
                          onClick={() =>
                            setMenu(menu === a.key ? undefined : a.key)
                          }
                        >
                          <Ellipsis size={19} />
                        </Button>
                        {menu === a.key && (
                          <div className={styles.menu}>
                            <button
                              onClick={() => open({ type: "edit", account: a })}
                            >
                              <KeyRound size={16} />
                              Atualizar credenciais
                            </button>
                            <button
                              onClick={() =>
                                open({ type: "disconnect", account: a })
                              }
                            >
                              <Unplug size={16} />
                              Desconectar do CRM
                            </button>
                          </div>
                        )}
                      </div>}
                    </div>
                  </>
                )}
              </div>
              {cfg?.canManage && (
                <div id={"sync-" + a.key} hidden={!active}>
                  <UazSyncSettings
                    open={active}
                    account={a.key}
                    groups={a.groupsEnabled}
                    onSaved={load}
                  />
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {dialog && (
        <CrmDialog
          busy={busy}
          onClose={() => open()}
          icon={
            dialog.type === "qr"
              ? QrCode
              : dialog.type === "disconnect"
                ? Unplug
                : dialog.type === "edit"
                  ? KeyRound
                  : Plus
          }
          title={
            dialog.type === "add"
              ? "Nova conexão"
              : dialog.type === "edit"
                ? "Atualizar credenciais"
                : dialog.type === "qr"
                  ? "Vincular WhatsApp"
                  : "Desconectar do CRM"
          }
          description={"account" in dialog ? dialog.account.name : undefined}
          footer={
            dialog.type === "qr" ? undefined : (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => open()}
                >
                  Cancelar
                </Button>
                {dialog.type === "disconnect" ? (
                  <Button
                    variant="destructive"
                    disabled={busy}
                    onClick={() =>
                      void change("DELETE", undefined, dialog.account.key)
                    }
                  >
                    Desconectar
                  </Button>
                ) : (
                  <Button form="uaz-credentials" type="submit" disabled={busy}>
                    {dialog.type === "add"
                      ? "Adicionar conexão"
                      : "Salvar credenciais"}
                  </Button>
                )}
              </>
            )
          }
        >
          {dialog.type === "qr" ? (
            <Image
              unoptimized
              src={dialog.qr}
              width={240}
              height={240}
              alt="QR Code para vincular o WhatsApp à instância"
              className="mx-auto"
            />
          ) : dialog.type === "disconnect" ? (
            <p>
              Deseja desconectar esta conta? As liberações de sincronização
              serão removidas. O histórico será preservado.
            </p>
          ) : (
            <form
              id="uaz-credentials"
              className="grid gap-4 text-sm"
              onSubmit={(e) => {
                e.preventDefault();
                const fields = new FormData(e.currentTarget);
                void change("PUT", {
                  baseUrl: fields.get("server"),
                  token: fields.get("token"),
                  ...(dialog.type === "edit"
                    ? { account: dialog.account.key }
                    : { mode }),
                });
              }}
            >
              <label className="grid gap-1">
                URL do servidor
                <input
                  className={styles.input}
                  data-dialog-autofocus
                  type="url"
                  name="server"
                  required
                  placeholder="https://sua-instancia.uazapi.com"
                />
              </label>
              <label className="grid gap-1">
                Token da instância
                <input
                  className={styles.input}
                  name="token"
                  type="password"
                  required
                  autoComplete="new-password"
                />
              </label>
              {dialog.type === "add" ? (
                <>
                  <SyncMode value={mode} onChange={setMode} />
                  <p className="text-xs text-text-2">
                    O modo escolhido se aplica a novas contas.
                    {mode === "selective" &&
                      " Envie 🚀🚀 para liberar ou 🔒🔒 para pausar. O destinatário verá os comandos."}
                  </p>
                </>
              ) : (
                <p>
                  Use a URL e o novo token da mesma instância. As regras de
                  sincronização serão mantidas.
                </p>
              )}
            </form>
          )}
          {notice && (
            <p role="alert" className="mt-3 text-sm">
              {notice}
            </p>
          )}
        </CrmDialog>
      )}
    </section>
  );
}
