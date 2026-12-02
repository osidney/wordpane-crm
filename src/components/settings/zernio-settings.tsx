"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
            : "Conta desconectada do Vocero.",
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
    <div className="max-w-2xl space-y-4">
      {native.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Zernio</CardTitle>
            <CardDescription>
              Conecte uma conta para receber e responder mensagens na caixa de
              entrada do Vocero.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {native.map((c) => (
              <Link
                key={c}
                className={buttonVariants({ variant: "outline" })}
                href={"/settings/" + c}
              >
                {CHANNEL_LABEL[c]}
              </Link>
            ))}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Outras contas do Zernio</CardTitle>
          <CardDescription>
            Vincule a rede no Zernio e selecione a conta que sua equipe poderá
            atender. A plataforma precisa oferecer mensagens diretas pela API de
            caixa de entrada.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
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
      {accounts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Contas conectadas</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {accounts.map((a) => (
              <div
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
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
            <Link href="/inbox/zernio" className={buttonVariants()}>
              Abrir conversas
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
