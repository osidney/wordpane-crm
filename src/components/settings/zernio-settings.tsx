"use client";
import { ArrowUpRight, Inbox, Link2, Plug } from "lucide-react";
import { TechnicalHeading, TechnicalHero } from "./technical-heading";
import styles from "./technical-settings.module.css";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
} from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { nativeZernioSettings, type InboxAccount } from "@/lib/zernio-inbox";
import { CHANNEL_LABEL, type Channel } from "@/lib/channels";

export function ZernioSettings({
  accounts,
  native,
}: {
  accounts: InboxAccount[];
  native: Channel[];
}) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [available, setAvailable] = useState<InboxAccount[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function perform(
    action: "discover" | "connect" | "disconnect",
    accountId?: string,
  ) {
    setBusy(true);
    setNotice("");
    try {
      const response = await fetch("/api/settings/zernio-extra", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          accountId,
          token: action === "disconnect" ? undefined : token.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error?.message ?? "Não foi possível concluir a operação.",
        );
      if (action === "discover") {
        setAvailable(data.accounts);
        if (!data.accounts.length)
          setNotice("Nenhuma conta ativa encontrada para esta chave.");
      } else {
        setNotice(
          action === "connect"
            ? "Conta conectada."
            : "Conta desconectada do CRM.",
        );
        setAvailable([]);
        setToken("");
        router.refresh();
      }
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Falha de conexão.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <TechnicalHero icon={Plug} title="Zernio" description="Conecte contas e gerencie os canais atendidos pela caixa de entrada." actions={
        <Link href="/inbox/zernio" className={buttonVariants({ variant: "outline" })}>
          Abrir conversas <ArrowUpRight size={16} aria-hidden />
        </Link>
      } />
      {native.length > 0 && <Card className={styles.panel}>
        <TechnicalHeading icon={Link2} title="Canais integrados" description="Acesse as configurações da rede que você deseja conectar." />
        <CardContent className={styles.panelBody + " flex flex-wrap gap-2"}>
          {native.map(channel => (
            <Link key={channel} href={"/settings/" + channel} className={buttonVariants({ variant: "outline" })}>
              {CHANNEL_LABEL[channel]} <ArrowUpRight size={15} aria-hidden />
            </Link>
          ))}
        </CardContent>
      </Card>}
      <div className={styles.twoColumns}>
        <Card className={styles.panel}>
          <TechnicalHeading icon={Plug} title="Outras contas do Zernio" description="Busque contas com mensagens diretas disponíveis pela API de caixa de entrada." />
          <CardContent className={styles.panelBody + " space-y-3"}>
          <label className="block text-sm font-semibold" htmlFor="zernio-key">
            Chave da API Zernio
          </label>
          <Input
            id="zernio-key"
            type="password"
            autoComplete="new-password"
            value={token}
            onChange={(e) => {
              setToken(e.target.value);
              setAvailable([]);
            }}
            disabled={busy}
          />
          <Button
            disabled={busy || !token.trim()}
            onClick={() => void perform("discover")}
          >
            Buscar contas
          </Button>
          {available.map((a) => {
            const nativeLink = Object.hasOwn(nativeZernioSettings, a.platform)
              ? nativeZernioSettings[a.platform]
              : undefined;
            return (
              <div
                key={a.accountId}
                className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm"
              >
                <span>
                  <strong>{a.name}</strong> · {a.platform}
                </span>
                {nativeLink ? (
                  native.some((c) => nativeLink === "/settings/" + c) ? (
                    <Link className="text-primary" href={nativeLink}>
                      Configurar canal
                    </Link>
                  ) : (
                    <span>Canal desativado na instalação</span>
                  )
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void perform("connect", a.accountId)}
                  >
                    {accounts.some((item) => item.accountId === a.accountId)
                      ? "Atualizar conexão"
                      : "Conectar"}
                  </Button>
                )}
              </div>
            );
          })}
          {notice && (
            <p role="status" className="text-sm">
              {notice}
            </p>
          )}
        </CardContent>
      </Card>
        <Card className={styles.panel}>
          <TechnicalHeading icon={Inbox} title="Contas conectadas" description="Contas disponíveis para atendimento da equipe." />
          <CardContent className={styles.panelBody + " space-y-3"}>
            {!accounts.length && <p className={styles.empty}>Nenhuma conta adicional conectada.</p>}
            {accounts.map((a) => (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm"
                key={a.accountId}
              >
                <span>
                  {a.name} · {a.platform}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void perform("disconnect", a.accountId)}
                >
                  Desconectar
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
