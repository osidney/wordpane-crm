"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  ShieldCheck,
  RefreshCw,
  Unplug,
  Cable,
  Activity,
  ExternalLink,
} from "lucide-react";
import {
  providerNames,
  providers,
  type MarketingReport,
  type Provider,
} from "@/lib/marketing";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { accountAction, marketingZernio } from "@/server/marketing/actions";
import { Head, Brand, currency } from "./charts";
import s from "./marketing.module.css";
export type Account = {
  id: string;
  name: string;
  provider: Provider;
  currency: string;
  timezone: string;
  source?: "direct" | "zernio";
  syncedAt: string | null;
  error: string | null;
};
const authErrors: Record<string, string> = {
  setup:
    "Configure as credenciais do aplicativo na instalação antes de conectar.",
  simulator: "As conexões externas estão bloqueadas no simulador local.",
  auth: "Não foi possível autorizar a conta. Refaça o acesso.",
  access: "Confira suas permissões na conta de anúncios.",
};
type Selectable = { id: string; name: string };
export function Accounts({
  data,
  accounts,
  selected,
  error,
  owner,
  view,
}: {
  data: MarketingReport;
  accounts: Account[];
  selected?: Provider;
  error?: string;
  owner: boolean;
  view: (a: Account) => void;
}) {
  const [dialog, change] = useState<"choose" | "list" | "disconnect" | null>(
      null,
    ),
    [loading, busy] = useState(false),
    [status, notice] = useState(""),
    [choice, pick] = useState<Provider>(selected ?? "google"),
    [list, load] = useState<Selectable[]>([]),
    [target, select] = useState<Selectable | null>(null),
    router = useRouter();
  async function action(
    kind: "list" | "connect" | "sync" | "disconnect",
    provider: Provider,
    id?: string,
  ) {
    if (loading) return;
    busy(true);
    notice("");
    try {
      const result = await accountAction(kind, provider, id);
      if (result.error) {
        notice(result.error);
        return;
      }
      if (kind === "list") {
        pick(provider);
        load(result.accounts ?? []);
        select(null);
        change("list");
        return;
      }
      change(null);
      notice(
        kind === "disconnect"
          ? "Conta desconectada."
          : kind === "connect"
            ? "Conta conectada."
            : "Sincronização concluída.",
      );
      if (kind === "disconnect") router.replace("/marketing?section=accounts");
      router.refresh();
    } catch {
      notice("Verifique a conexão e atualize a página antes de repetir.");
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <div className={s.between}>
        <div>
          <h2>Contas de anúncios</h2>
          <p>
            {accounts.length}{" "}
            {accounts.length === 1 ? "conta conectada" : "contas conectadas"} ·
            Sincronização de métricas
          </p>
        </div>
        {owner && (
          <Button
            disabled={loading}
            onClick={() => {
              notice("");
              change("choose");
            }}
          >
            <Plus size={16} /> Conectar conta
          </Button>
        )}
      </div>
      {error && (
        <p className={s.note} role="alert">
          {Object.hasOwn(authErrors, error)
            ? authErrors[error]
            : "Confira a configuração da integração."}
        </p>
      )}
      {selected && owner && !error && (
        <div className={s.callout}>
          <Brand provider={selected} />
          <div>
            <h3>Selecione as contas autorizadas</h3>
            <p>Consulte a lista após autorizar o acesso à plataforma.</p>
          </div>
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => action("list", selected)}
          >
            Listar contas
          </Button>
        </div>
      )}
      {!dialog && (status || loading) && (
        <p role="status" className={s.note}>
          {loading ? "Consultando a plataforma…" : status}
        </p>
      )}
      {!accounts.length && (
        <p className={s.empty}>
          Conecte uma conta via Zernio ou diretamente pelo Google Ads ou Meta
          Ads para importar investimentos e acompanhar o desempenho das
          campanhas.
        </p>
      )}
      <div className={s.half}>
        {accounts.map((a) => {
          const rows = data.campaigns.filter(
            (c) => c.provider === a.provider && c.accountId === a.id,
          );
          return (
            <section className={s.card} key={a.provider + ":" + a.id}>
              <div className={s.head}>
                <Brand provider={a.provider} />
                <span className={s.badge + (a.error ? " " + s.warning : "")}>
                  {a.error
                    ? "Revisar conexão"
                    : a.syncedAt
                      ? "Conectada"
                      : "Aguardando sincronização"}
                </span>
              </div>
              <div>
                <h2>{a.name}</h2>
                <p>
                  {a.source === "zernio" ? "Via Zernio" : "Conexão direta"} · ID{" "}
                  {a.id} · {a.currency} · {a.timezone}
                </p>
              </div>
              <div className={s.line + " " + s.between}>
                Última sincronização{" "}
                <b>
                  {a.syncedAt
                    ? new Date(a.syncedAt).toLocaleString("pt-BR", {
                        timeZone: "UTC",
                      }) + " UTC"
                    : "Sem registro"}
                </b>
              </div>
              {rows.length > 0 && (
                <div className={s.between}>
                  {rows.length} {rows.length === 1 ? "campanha" : "campanhas"}{" "}
                  no período{" "}
                  <b>
                    {currency(a.currency)(
                      rows.reduce((sum, c) => sum + c.spend, 0),
                    )}
                  </b>
                </div>
              )}
              {a.error && <p className={s.note}>{a.error}</p>}
              <div className={s.row + " " + s.line}>
                <Button size="sm" variant="ghost" onClick={() => view(a)}>
                  Ver campanhas
                </Button>
                {owner && (
                  <>
                    <Button
                      size="sm"
                      disabled={loading}
                      variant="outline"
                      onClick={() => action("sync", a.provider, a.id)}
                    >
                      <RefreshCw size={14} /> Sincronizar
                    </Button>
                    <Button
                      size="sm"
                      disabled={loading}
                      variant="ghost"
                      onClick={() => {
                        pick(a.provider);
                        select(a);
                        notice("");
                        change("disconnect");
                      }}
                    >
                      <Unplug size={14} />
                      Desconectar
                    </Button>
                  </>
                )}
              </div>
            </section>
          );
        })}
      </div>
      <section className={s.card}>
        <Head icon={Activity} title="Saúde do rastreamento" />
        <div className={s.between}>
          Leads sem atribuição no CRM <b>{data.unattributed}</b>
        </div>
        <div className={s.between}>
          Vendas sem atribuição no CRM <b>{data.unattributedSales}</b>
        </div>
        <p>
          Os registros sem vínculo comprovado não entram no retorno dos
          anúncios. Os totais sem atribuição abrangem toda a empresa.
        </p>
        {data.alerts.map((x, i) => (
          <p key={i} className={s.note}>
            {x}
          </p>
        ))}
      </section>
      {dialog && (
        <CrmDialog
          compact
          icon={Cable}
          title={
            dialog === "choose"
              ? "Conectar conta"
              : dialog === "list"
                ? "Contas autorizadas"
                : "Desconectar conta?"
          }
          busy={loading}
          onClose={() => {
            change(null);
            notice("");
          }}
        >
          <div className={s.form}>
            {dialog === "choose" ? (
              <>
                <div className={s.row}>
                  <ShieldCheck size={16} />
                  Sincronização de métricas
                </div>
                <p>
                  A importação consulta campanhas, anúncios e métricas sem
                  alterar os orçamentos.
                </p>
                <ZernioPicker
                  accounts={accounts}
                  loading={loading}
                  busy={busy}
                  done={() => {
                    notice("Conta conectada via Zernio.");
                    change(null);
                    router.refresh();
                  }}
                />
                <h3>Conexão direta</h3>
                {(["google", "meta"] as const).map((p) => (
                  <div key={p} className={s.note}>
                    <Brand provider={p} />
                    <div className={s.row}>
                      <a
                        href={"/api/marketing/" + p + "/connect"}
                        className={buttonVariants({
                          size: "sm",
                          variant: "outline",
                        })}
                      >
                        Autorizar <ExternalLink size={14} />
                      </a>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={loading}
                        onClick={() => action("list", p)}
                      >
                        Já autorizei
                      </Button>
                    </div>
                  </div>
                ))}
              </>
            ) : dialog === "list" ? (
              <>
                <Brand provider={choice} />
                {list.length ? (
                  <>
                    <select
                      aria-label="Conta de anúncios"
                      value={target?.id ?? ""}
                      onChange={(e) =>
                        select(
                          list.find((a) => a.id === e.target.value) ?? null,
                        )
                      }
                      disabled={loading}
                    >
                      <option value="">Selecione uma conta</option>
                      {list.map((a) => (
                        <option value={a.id} key={a.id}>
                          {a.name} · {a.id}
                        </option>
                      ))}
                    </select>
                    {target &&
                      accounts.some(
                        (a) =>
                          a.provider === choice &&
                          a.id === target.id &&
                          a.source === "zernio",
                      ) && (
                        <p className={s.note}>
                          A conexão direta substituirá a Zernio nesta conta. O
                          histórico será mantido.
                        </p>
                      )}
                    <Button
                      disabled={!target || loading}
                      onClick={() => action("connect", choice, target?.id)}
                    >
                      Conectar e sincronizar
                    </Button>
                  </>
                ) : (
                  <p>
                    Nenhuma conta disponível. Confira as permissões na
                    plataforma.
                  </p>
                )}
              </>
            ) : (
              <>
                <h3>{target?.name}</h3>
                <p>
                  O CRM deixará de consultar essa conta. O histórico importado
                  será mantido. Ações e anúncios na plataforma não serão
                  alterados.
                </p>
                <Button
                  disabled={loading}
                  onClick={() => action("disconnect", choice, target?.id)}
                >
                  Confirmar desconexão
                </Button>
              </>
            )}
            {(loading || status) && (
              <p role="status">
                {loading ? "Consultando a plataforma…" : status}
              </p>
            )}
          </div>
        </CrmDialog>
      )}
    </>
  );
}

function ZernioPicker({
  accounts,
  loading,
  busy,
  done,
}: {
  accounts: Account[];
  loading: boolean;
  busy: (v: boolean) => void;
  done: () => void;
}) {
  const [keys, setKeys] = useState<{ id: string; label: string }[] | null>(
    null,
  );
  const [keyId, setKeyId] = useState("");
  const [manual, setManual] = useState("");
  const router = useRouter();
  const [message, setMessage] = useState("");
  const [list, setList] =
    useState<Awaited<ReturnType<typeof marketingZernio>>["accounts"]>();
  const [index, setIndex] = useState("");
  const target = index ? list?.[Number(index)] : undefined;
  const existing =
    target &&
    accounts.find((a) => a.provider === target.provider && a.id === target.id);
  function reset() {
    setList(undefined);
    setIndex("");
    setMessage("");
  }
  async function request(kind: "keys" | "discover" | "connect") {
    if (loading) return;
    busy(true);
    setMessage("Consultando a Zernio…");
    const key = keyId ? { saved: keyId } : { manual };
    try {
      const result = await marketingZernio(
        kind === "keys"
          ? { kind }
          : kind === "connect" && target
            ? {
                kind,
                key,
                id: target.id,
                manager: target.manager,
                provider: target.provider,
              }
            : { kind: "discover", key },
      );
      if (result.error) {
        if (kind === "connect") router.refresh();
        setMessage(result.error);
        return;
      }
      setMessage("");
      if (result.keys) {
        setKeys(result.keys);
        setKeyId(result.keys[0]?.id ?? "");
      } else if (result.accounts) {
        setList(result.accounts);
        setIndex("");
      } else done();
    } catch {
      setMessage("Confira a conexão com a Zernio e tente novamente.");
    } finally {
      busy(false);
    }
  }
  return (
    <div className={s.note}>
      <h3>Zernio · 9 plataformas</h3>
      <p>{providers.map((p) => providerNames[p]).join(", ")}.</p>
      {!keys ? (
        <Button disabled={loading} onClick={() => request("keys")}>
          <Cable size={15} />
          Usar Zernio
        </Button>
      ) : (
        <>
          {!!keys.length && (
            <label className="grid min-w-0 gap-1">
              Chave da empresa
              <select
                disabled={loading}
                value={keyId}
                onChange={(e) => {
                  reset();
                  setKeyId(e.target.value);
                  setManual("");
                }}
              >
                {keys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
                <option value="">Outra chave</option>
              </select>
            </label>
          )}
          {!keyId && (
            <label className="grid min-w-0 gap-1">
              Chave de API da Zernio
              <input
                type="password"
                autoComplete="off"
                disabled={loading}
                value={manual}
                onChange={(e) => {
                  reset();
                  setManual(e.target.value);
                }}
              />
            </label>
          )}
          <p>
            Autorize as contas de anúncios na Zernio antes de buscar. O acesso
            às mensagens não concede acesso aos anúncios.
          </p>
          <Button
            size="sm"
            variant="outline"
            disabled={loading || (!keyId && !manual.trim())}
            onClick={() => request("discover")}
          >
            Buscar contas
          </Button>
          {list &&
            (list.length ? (
              <>
                <label className="grid min-w-0 gap-1">
                  Conta de anúncios
                  <select
                    disabled={loading}
                    value={index}
                    onChange={(e) => setIndex(e.target.value)}
                  >
                    <option value="">Selecione uma conta</option>
                    {list.map((a, i) => (
                      <option key={a.provider + ":" + a.id} value={i}>
                        {providerNames[a.provider]} · {a.name} · {a.id} ·{" "}
                        {a.currency}
                      </option>
                    ))}
                  </select>
                </label>
                {existing && (
                  <p>
                    A conexão{" "}
                    {existing.source === "zernio" ? "Zernio" : "direta"} será
                    substituída nesta conta. O histórico será mantido.
                  </p>
                )}
                <Button
                  disabled={loading || !target}
                  onClick={() => request("connect")}
                >
                  {existing ? "Substituir conexão" : "Conectar e sincronizar"}
                </Button>
              </>
            ) : (
              <p>
                Nenhuma conta de anúncios disponível para essa chave. Confira as
                permissões e os perfis na Zernio.
              </p>
            ))}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
