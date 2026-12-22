"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { GoogleAdsIcon } from "@/components/marketing/google-ads-icon";
import { marketingZernio } from "@/server/marketing/actions";
import { providerNames, zernioAdsProvider, type AdsConnection } from "@/lib/marketing";

type Advertiser = NonNullable<Awaited<ReturnType<typeof marketingZernio>>["accounts"]>[number];

import { brandForAccount, ChannelBadge } from "@/components/channel-badge";
import { ArrowUpRight, Inbox, Link2, Plug } from "lucide-react";
import { TechnicalHeading, TechnicalHero } from "./technical-heading";
import styles from "./technical-settings.module.css";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nativeZernioSettings, type InboxAccount } from "@/lib/zernio-inbox";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";

function AdsProfile({ account }: { account: AdsConnection | Advertiser }) {
  const channel = brandForAccount(account.provider);
  return (
    <div className="flex min-w-0 items-center gap-3 [overflow-wrap:anywhere]">
      {account.provider === "google" ? <GoogleAdsIcon size={30} /> :
       channel ? <ChannelBadge channel={channel} className="size-7 shrink-0" /> : <Plug size={22} />}
      <div>
        <strong>{account.name}</strong>
        <p className="text-xs text-text-2">{providerNames[account.provider]} · ID {account.id} · {account.currency}</p>
      </div>
    </div>
  );
}

function Profile({ account }: { account: InboxAccount }) {
  const channel = brandForAccount(account.platform);
  const label = account.platform === "googlebusiness" ? "Perfil da Empresa no Google · Avaliações" :
    channel && Object.hasOwn(CHANNEL_LABEL, channel) ? CHANNEL_LABEL[channel as Channel] : account.platform;
  return (
    <div className="flex min-w-0 items-center gap-3">
      {channel && <ChannelBadge channel={channel} className="size-7 shrink-0" />}
      <div>
        <strong>{account.name}</strong>
        <p className="text-xs text-text-2">{label}</p>
      </div>
    </div>
  );
}

export function ZernioSettings({
  accounts, ads, adsEnabled, direct,
  keys,
  connected,
  owner,
  native,
}: {
  accounts: InboxAccount[];
  ads: AdsConnection[];
  adsEnabled: boolean;
  direct: string[];
  keys: { id: string; label: string }[];
  connected: InboxAccount[];
  owner: boolean;
  native: Channel[];
}) {
  const router = useRouter();
  const [key, setKey] = useState<string | null>(null);
  const selected = key ?? keys[0]?.id ?? "";
  const [token, setToken] = useState("");
  const [available, setAvailable] = useState<InboxAccount[]>([]);
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);
  const adsKey = selected ? { saved: selected } : { manual: token.trim() };
  async function connectAd(a: Advertiser) {
    setBusy(true);
    setNotice("Conectando " + providerNames[a.provider] + "…");
    try {
      const result = await marketingZernio({kind:"connect",key:adsKey,provider:a.provider,id:a.id,manager:a.manager});
      if (result.error) setNotice(result.error);
      else {
        reset();
        setKey(null);
        setNotice(providerNames[a.provider] + " conectado ao Marketing.");
      }
    } catch {
      setNotice("Confira o estado da conta em Marketing antes de tentar novamente.");
    } finally {
      router.refresh();
      setBusy(false);
    }
  }
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function perform(
    action: "discover" | "connect" | "disconnect",
    accountId?: string,
    endpoint?: string,
  ) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch(endpoint ? "/api" + endpoint : "/api/settings/zernio-extra", {
        method: endpoint ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          accountId,
          ...(endpoint ? { source: "zernio", accountRef: accountId } : {}),
          ...(action === "disconnect" ? {} : selected ? { savedKey: selected } : { token: token.trim() }),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível concluir a operação.");
      if (action === "discover") {
        const found: InboxAccount[] = data.accounts;
        setAdvertisers([]);
        setAvailable(found.filter(a => !zernioAdsProvider(a.platform)));
        if (found.some(a => zernioAdsProvider(a.platform))) {
          if (!adsEnabled) {
            setNotice(owner ? "Ative o módulo Marketing para conectar contas de anúncios." : "O proprietário pode conectar as contas de anúncios em Marketing.");
            return;
          }
          const result = await marketingZernio({kind:"discover",key:adsKey});
          if (result.error || !result.accounts?.length)
            setNotice(result.error || "Selecione uma conta de anúncios no Zernio para liberar o acesso.");
          else setAdvertisers(result.accounts);
        }
        if (!data.accounts.length) setNotice("Nenhuma conta ativa encontrada para esta chave.");
      } else {
        setNotice(
          action === "connect" ? data.webhook?.message || "Conta conectada." : "Conta desconectada do CRM.",
        );
        setAdvertisers([]);
        setAvailable([]);
        setToken("");
        setKey(null);
        router.refresh();
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  const all = [...connected, ...accounts];
  const pending = available.filter((item) => !all.some((a) => a.accountId === item.accountId));
  const pendingAds = advertisers.filter(a => !ads.some(b => b.provider===a.provider && b.id===a.id));
  const count = pending.length + pendingAds.length;
  function reset() {
    setAdvertisers([]);
    setToken("");
    setAvailable([]);
    setNotice("");
  }
  return (
    <div className={styles.page}>
      <TechnicalHero
        icon={Plug}
        title="Conexões do Zernio"
        description="Busque perfis vinculados à sua conta e escolha quais conectar ao CRM."
        actions={
          <Link href="/inbox/zernio" className={buttonVariants({ variant: "outline" })}>
            Abrir conversas <ArrowUpRight size={16} />
          </Link>
        }
      />
      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-end gap-3">
          {keys.length > 0 && (
            <label className="grid min-w-0 flex-1 basis-56 gap-2 text-sm font-semibold">
              Chave salva
              <select
                disabled={busy}
                className="min-w-0 rounded-lg border bg-background p-2"
                value={selected}
                onChange={(e) => {
                  reset();
                  setKey(e.target.value);
                }}
              >
                {keys.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
                <option value="">Usar outra chave</option>
              </select>
            </label>
          )}
          {!selected && (
            <label className="grid min-w-0 flex-1 basis-60 gap-2 text-sm font-semibold">
              Chave de API do Zernio
              <Input
                type="password"
                autoComplete="off"
                disabled={busy}
                value={token}
                onChange={(e) => {
                  reset();
                  setToken(e.target.value);
                }}
              />
            </label>
          )}
          <Button disabled={busy || (!selected && !token.trim())} onClick={() => void perform("discover")}>
            {busy ? "Aguarde…" : "Buscar novas contas"}
          </Button>
        </div>
        {!selected && <p className="text-xs text-text-2">A chave fica salva ao conectar uma conta.</p>}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
      </Card>
      {(available.length > 0 || advertisers.length > 0) && (
        <Card className={styles.panel}>
          <TechnicalHeading icon={Link2} title={`Disponíveis para conectar (${count})`} />
          {!count && <p className="p-4 text-sm">Todas as contas encontradas já estão conectadas.</p>}
          {pendingAds.map(a => (
            <div key={a.provider+":"+a.id} className="flex flex-wrap items-center gap-3 border-b p-4 text-sm [&>:last-child]:ml-auto">
              <AdsProfile account={a} />
              {direct.includes(a.provider+":"+a.id) ?
                <Link href="/marketing?section=accounts" className={buttonVariants({variant:"outline"})}>Gerenciar conexão direta</Link> :
                <Button disabled={busy} variant="outline" onClick={() => void connectAd(a)}>Conectar</Button>}
            </div>
          ))}
          {pending.map((a) => {
            const path = Object.hasOwn(nativeZernioSettings, a.platform)
              ? nativeZernioSettings[a.platform]
              : undefined;
            const supported = native.some((c) => path === "/settings/" + c);
            return (
              <div
                className="flex flex-wrap items-center gap-3 border-b p-4 [&>:last-child]:ml-auto text-sm"
                key={a.accountId}
              >
                <Profile account={a} />
                {a.platform === "googlebusiness" && !adsEnabled ? (
                  <span>Requer acesso de proprietário ao módulo Marketing.</span>
                ) : path && (!supported || !owner) ? (
                  <span>{supported ? "Somente o proprietário pode conectar." : "Canal desativado"}</span>
                ) : (
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        path &&
                        !(await askCrm({title:"Conectar conta?", message:"Conectar " +
                            a.name +
                            "? Se já houver uma conta neste canal, ela será substituída.", confirmLabel:"Conectar conta", tone:"success"}))
                      )
                        return;
                      void perform("connect", a.accountId, path);
                    }}
                  >
                    Conectar
                  </Button>
                )}
              </div>
            );
          })}
        </Card>
      )}
      <Card className={styles.panel}>
        <TechnicalHeading icon={Inbox} title={`Já conectadas ao CRM (${all.length + ads.length})`} />
        <CardContent className="divide-y px-4 pb-0">
          {!all.length && !ads.length && <p className="py-4 text-sm text-text-2">Nenhuma conta conectada pelo Zernio.</p>}
          {ads.map(a => (
            <div key={a.provider+":"+a.id} className="flex flex-wrap items-center gap-3 py-4 text-sm">
              <AdsProfile account={a}/>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <span className={a.error ? "text-xs font-semibold text-amber-700" : "text-xs font-semibold text-brand-text"}>
                  {a.error ? "Revisar sincronização" : a.synced ? "Conectada" : "Sincronizando"}
                </span>
                <Link className={buttonVariants({variant:"outline"})} href="/marketing?section=accounts">Configurar</Link>
              </div>
            </div>
          ))}
          {all.map((a) => (
            <div
              key={a.accountId}
              className="flex flex-wrap items-center gap-2 py-4 [&>:nth-child(2)]:ml-auto text-sm"
            >
              <Profile account={a} />
              {a.platform === "googlebusiness" && (
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-brand-text">Conectada</span>
                  {adsEnabled && <Link className={buttonVariants({ variant: "outline" })} href="/marketing?section=reviews">Ver avaliações</Link>}
                </div>
              )}
              {connected.includes(a) ? (
                <Link className={buttonVariants({ variant: "outline" })} href={"/settings/" + a.platform}>
                  Configurar
                </Link>
              ) : (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void perform("disconnect", a.accountId)}
                >
                  Desconectar
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
      {native.length > 0 && (
        <details className="rounded-2xl border bg-card p-4">
          <summary className="cursor-pointer text-sm font-semibold">Configuração avançada por canal</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {native.map((c) => (
              <Link key={c} href={"/settings/" + c} className={buttonVariants({ variant: "outline" })}>
                {CHANNEL_LABEL[c]}
              </Link>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
