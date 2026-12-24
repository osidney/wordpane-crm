"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Cable,
  Copy,
  FlaskConical,
  Link2Off,
  RefreshCw,
  Webhook,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { paidIntakeAction } from "@/server/marketing/paid-intake-actions";
import type { Provider } from "@/server/marketing/paid-intake";

const names = {
  google: "Google Ads",
  meta: "Meta Lead Ads",
  tiktok: "TikTok via Make",
  site: "Página externa",
};
const docs = {
  google: "https://developers.google.com/google-ads/webhook/docs/testing",
  meta: "https://developers.facebook.com/docs/marketing-api/guides/lead-ads/retrieving/",
  tiktok:
    "https://ads.us.tiktok.com/resources/help/article/how-to-integrate-tiktok-lead-generation-with-make",
};
type State = Awaited<ReturnType<typeof paidIntakeAction>>;
const input =
  "mt-1 h-10 w-full min-w-0 rounded-xl border bg-background px-3 text-sm font-normal";
const panel = "min-w-0 rounded-2xl border bg-card p-5 space-y-4";
export function PaidIntake() {
  const [data, set] = useState<State>({}),
    [busy, working] = useState(false),
    [provider, choose] = useState<Provider>("google"),
    [target, remove] = useState<NonNullable<State["items"]>[number]>();
  const [feedback, say] = useState("");
  useEffect(() => {
    let live = true;
    void paidIntakeAction({ op: "list" })
      .then((r) => {
        if (live) set(r);
      })
      .catch(() => {
        if (live) set({ error: "Falha ao carregar conexões." });
      });
    return () => {
      live = false;
    };
  }, []);
  async function run(action: unknown) {
    working(true);
    say("");
    try {
      const r = await paidIntakeAction(action);
      if (r.error) {
        say(r.error);
        return false;
      }
      set(r);
      say(r.notice ?? "");
      remove(undefined);
      return true;
    } catch {
      say("Falha ao acessar a integração. Tente novamente.");
      return false;
    } finally {
      working(false);
    }
  }
  return (
    <div className="space-y-4 text-sm">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Captação de leads</h2>
          <p className="text-text-2">
            Conecte seus formulários ao funil, com responsável e prazo de
            retorno.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => run({ op: "list" })}
        >
          <RefreshCw size={15} />
          Atualizar
        </Button>
      </header>
      {data.error && <p role="alert">{data.error}</p>}
      {feedback && (
        <p role="status" className="rounded-xl border bg-card p-3">
          {feedback}
        </p>
      )}
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-2">
        <section className={panel}>
          <h3 className="flex items-center gap-2 font-bold">
            <Cable size={18} className="text-accent" />
            Nova integração
          </h3>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(names) as Provider[]).map((k) => (
              <Button
                key={k}
                variant={k === provider ? "default" : "outline"}
                disabled={busy}
                onClick={() => {
                  choose(k);
                  say("");
                }}
                aria-pressed={k === provider}
              >
                {names[k]}
              </Button>
            ))}
          </div>
          <p className="text-text-2">
            Escolha um webhook com a etapa, os campos e o responsável definidos
            em{" "}
            <Link
              className="font-semibold text-accent-text underline"
              href="/settings/modules/forms"
            >
              Formulários
            </Link>
            . Cadastros conflitantes aguardam revisão.
          </p>
          {data.hooks?.length === 0 ? (
            <p className="rounded-xl bg-subtle p-3">
              Crie um webhook em Formulários e atualize esta página para
              continuar.
            </p>
          ) : (
            data.hooks && (
              <form
                className="space-y-4"
                key={provider}
                autoComplete="off"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  if (
                    await run({
                      op: "add",
                      provider,
                      hook: f.get("hook"),
                      form: f.get("form") || "",
                      page: f.get("page") || "",
                      credentials: {
                        key: f.get("key"),
                        token: f.get("token") || "",
                        appSecret: f.get("appSecret") || "",
                      },
                    })
                  )
                    form.reset();
                }}
              >
                <label className="block font-medium">
                  Webhook de destino
                  <select required name="hook" className={input}>
                    {data.hooks.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  {provider === "meta" && (
                    <label className="font-medium">
                      ID da página
                      <input
                        className={input}
                        name="page"
                        inputMode="numeric"
                        pattern="[0-9]+"
                        required
                      />
                    </label>
                  )}
                  <label className="font-medium">
                    ID do formulário externo
                    <input
                      className={input}
                      placeholder="Todos (opcional)"
                      name="form"
                      maxLength={100}
                    />
                  </label>
                  <label className="font-medium">
                    {provider === "meta"
                      ? "Chave de verificação"
                      : provider === "google"
                        ? "Chave do Google"
                        : "Chave de integração"}
                    <input
                      className={input}
                      name="key"
                      type="password"
                      autoComplete="new-password"
                      required
                      minLength={16}
                      placeholder="16 a 256 caracteres"
                    />
                  </label>
                  {provider === "meta" && (
                    <>
                      <label className="font-medium">
                        Segredo do aplicativo
                        <input
                          type="password"
                          autoComplete="new-password"
                          className={input}
                          name="appSecret"
                          required
                        />
                      </label>
                      <label className="font-medium">
                        Token da página
                        <input
                          className={input}
                          name="token"
                          autoComplete="new-password"
                          type="password"
                          required
                        />
                      </label>
                    </>
                  )}
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={(e) => {
                      const form = e.currentTarget.form;
                      if (form)
                        void run({
                          op: "test",
                          provider,
                          hook: new FormData(form).get("hook"),
                        });
                    }}
                  >
                    <FlaskConical size={16} />
                    Testar exemplo
                  </Button>
                  <Button type="submit" disabled={busy}>
                    Conectar entrada
                  </Button>
                </div>
              </form>
            )
          )}
          <details
            className="border-t pt-3 text-text-2"
            open
            key={provider + "-help"}
          >
            <summary className="cursor-pointer font-semibold">
              Como configurar {names[provider]}
            </summary>
            <p className="mt-2">
              Use HTTPS e uma chave aleatória exclusiva. Salve a entrada e copie
              o endereço gerado.
            </p>
            {provider === "google" ? (
              <p>
                No formulário de leads do Google Ads, cole a URL e a mesma
                chave. Use o teste do Google e confira o status aqui. Solicite
                telefone ou e-mail.
              </p>
            ) : provider === "meta" ? (
              <p>
                Configure o retorno da página e a chave de verificação no
                aplicativo Meta. Assine o evento leadgen e vincule o aplicativo
                à página. Use um token com acesso a leads e anúncios. A chave de
                verificação deve ser diferente do segredo e do token.
              </p>
            ) : (
              <>
                <p>
                  {provider === "tiktok"
                    ? "No Make, use o gatilho TikTok Lead Forms seguido de uma requisição HTTP."
                    : "No servidor da página, faça uma requisição HTTP. Nunca exponha a chave no navegador."}{" "}
                  Envie POST com JSON e cabeçalho{" "}
                  <code>Authorization: Bearer SUA_CHAVE</code>.
                </p>
                <pre className="my-2 whitespace-pre-wrap break-all rounded-xl bg-subtle p-3 text-xs">
                  {JSON.stringify(
                    {
                      is_test: true,
                      lead_id: "id-unico",
                      name: "Contato",
                      email: "contato@example.com",
                      campaign_id: "123",
                      ad_group_id: "456",
                      ad_id: "789",
                      ...(provider === "site"
                        ? { utm_source: "google", gclid: "id-do-clique" }
                        : { ttclid: "id-do-clique" }),
                    },
                    null,
                    2,
                  )}
                </pre>
                <p>
                  Envie o ID real de cada envio em lead_id e inclua form_id se
                  configurado. Retire is_test para cadastrar. Use apenas IDs e
                  parâmetros reais.
                </p>
              </>
            )}
            {provider !== "site" && (
              <a
                href={docs[provider]}
                className="mt-2 inline-block font-medium text-accent-text underline"
                target="_blank"
                rel="noreferrer"
              >
                Documentação da plataforma
              </a>
            )}
          </details>
        </section>
        <section className={panel}>
          <h3 className="flex items-center gap-2 font-bold">
            <Webhook size={18} className="text-accent" />
            Entradas configuradas · {data.items?.length ?? 0}
          </h3>
          {!data.items?.length && (
            <p className="text-text-2">
              As conexões e o último recebimento aparecerão aqui.
            </p>
          )}
          {data.items?.map((item) => (
            <article className="space-y-3 border-t pt-4" key={item.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="break-all">
                  {names[item.provider]} · {item.name}
                </strong>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => remove(item)}
                  disabled={busy}
                >
                  Desativar
                </Button>
              </div>
              {(item.page || item.form) && (
                <p className="break-all text-xs text-text-2">
                  {[
                    item.page && "Página " + item.page,
                    item.form && "Formulário " + item.form,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
              <div className="flex items-center gap-2 rounded-xl bg-subtle p-3">
                <code className="min-w-0 flex-1 break-all text-xs">
                  {data.url}
                  {item.id}
                </code>
                <Button
                  variant="outline"
                  size="sm"
                  aria-label="Copiar endereço"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(data.url + item.id);
                      say("Endereço copiado.");
                    } catch {
                      say("Selecione o endereço e copie manualmente.");
                    }
                  }}
                >
                  <Copy size={15} />
                </Button>
              </div>
              <p className="text-xs text-text-2">
                {item.result ?? "Aguardando primeiro evento"}
                {item.received &&
                  " · " + new Date(item.received).toLocaleString("pt-BR")}
              </p>
            </article>
          ))}
        </section>
      </div>
      {target && (
        <CrmDialog
          title="Desativar entrada?"
          confirmation="warning"
          icon={Link2Off}
          onClose={() => remove(undefined)}
          busy={busy}
          footer={
            <>
              <Button
                disabled={busy}
                variant="outline"
                onClick={() => remove(undefined)}
              >
                Cancelar
              </Button>
              <Button
                disabled={busy}
                onClick={() => run({ op: "remove", id: target.id })}
              >
                Desativar
              </Button>
            </>
          }
        >
          O endereço de {names[target.provider]} para {target.name} deixará de
          receber novos leads. Os contatos existentes serão preservados.
        </CrmDialog>
      )}
    </div>
  );
}
