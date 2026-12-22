"use client";
import {
  ArrowRight,
  ContactRound,
  LockKeyhole,
  MapPin,
  ReceiptText,
} from "lucide-react";
import { BrandLogo, type BrandingMark } from "@/components/brand-mark";
import s from "@/components/contacts/registration-form.module.css";
import { useState, useEffect } from "react";
import { billingDetails, type BillingDetails } from "@/lib/billing-profile";
import { Input } from "@/components/ui/input";
import { RegistrationSuccess } from "@/components/contacts/registration-success";
import { Button } from "@/components/ui/button";
const fields: [keyof BillingDetails, string][] = [
  ["name", "Nome completo ou razão social"],
  ["cpfCnpj", "CPF ou CNPJ"],
  ["email", "E-mail financeiro"],
  ["phone", "Telefone de cobrança"],
  ["postalCode", "CEP"],
  ["address", "Rua ou avenida"],
  ["addressNumber", "Número"],
  ["complement", "Complemento (opcional)"],
  ["province", "Bairro"],
  ["city", "Cidade"],
  ["state", "UF"],
];
export function PublicBilling({ branding }: { branding: BrandingMark }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const sync = () => setToken(window.location.hash.slice(1));
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  return (
    <main className={s.page}>
      <div className={s.frame}>
        <header className={s.masthead}>
          <BrandLogo branding={branding} />
          <span className={s.privateLabel}>
            <LockKeyhole size={14} aria-hidden /> Link individual
          </span>
        </header>
        <header className={s.hero}>
          <span className={s.heroIcon}>
            <ReceiptText size={20} aria-hidden />
          </span>
          <div>
            <h1>Dados de faturamento</h1>
            <p>
              Informe os dados da pessoa ou empresa responsável pelo pagamento.
            </p>
          </div>
        </header>
        {token === null ? (
          <p className={s.status} role="status">
            Carregando cadastro…
          </p>
        ) : /^[a-zA-Z0-9_-]{32,1024}$/.test(token) ? (
          <ProfileForm key={token} token={token} />
        ) : (
          <p className={s.status} role="alert">
            Este link está indisponível. Solicite um novo link à equipe.
          </p>
        )}
      </div>
    </main>
  );
}

export function ProfileForm({
  token,
  contactId,
  initial,
  linkedPortal = false,
  onSaved,
}: {
  token?: string;
  linkedPortal?: boolean;
  onSaved?: () => void;
  contactId?: string;
  initial?: BillingDetails | null;
}) {
  const [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [whatsappUrl, setWhatsappUrl] = useState<string | null>(null),
    [done, setDone] = useState(false),
    [link, setLink] = useState("");
  const [values, setValues] = useState<Partial<BillingDetails>>(initial ?? {});
  const url = contactId
    ? "/api/contacts/" + encodeURIComponent(contactId) + "/billing"
    : "/api/billing-registration";
  function renderField([key, label]: (typeof fields)[number]) {
    return (
      <label key={key} className={contactId ? "text-sm" : s.field}>
        {label}
        <Input
          mask={key === "cpfCnpj" ? "document" : undefined}
          name={key}
          inputMode={
            !contactId && (key === "postalCode" || key === "cpfCnpj")
              ? "numeric"
              : undefined
          }
          autoComplete={
            contactId
              ? undefined
              : {
                  name: "name",
                  email: "email",
                  phone: "tel",
                  postalCode: "postal-code",
                  city: "address-level2",
                  state: "address-level1",
                  province: "address-level3",
                  address: "address-line1",
                  complement: "address-line2",
                  addressNumber: "off",
                  cpfCnpj: "off",
                }[key]
          }
          type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
          required={key !== "complement"}
          maxLength={key === "state" ? 2 : 254}
          value={values[key] ?? ""}
          onChange={(e) => setValues({ ...values, [key]: e.target.value })}
        />
      </label>
    );
  }
  if (done && !contactId)
    return <RegistrationSuccess whatsappUrl={whatsappUrl} />;
  return (
    <div className={contactId ? "space-y-4" : s.layout}>
      {linkedPortal && contactId && (
        <Button
          disabled={busy}
          variant="outline"
          onClick={async () => {
            setBusy(true);
            try {
              const r = await fetch(
                "/api/contacts/" +
                  encodeURIComponent(contactId) +
                  "/clientfence",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "billing" }),
                },
              );
              const d = await r.json();
              if (!r.ok) throw Error(d.error?.message);
              setValues((previous) => {
                const next = { ...previous };
                for (const [key] of fields)
                  if (!next[key]?.trim() && typeof d[key] === "string")
                    next[key] = d[key];
                return next;
              });
              setNotice(
                "Confira os dados sugeridos, complete os campos em branco e salve o cadastro.",
              );
            } catch (e) {
              setNotice(
                e instanceof Error
                  ? e.message
                  : "Falha ao consultar a área do cliente.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          Preencher campos vazios pelo ClientFence
        </Button>
      )}
      <form
        method="post"
        className={contactId ? "grid gap-3 sm:grid-cols-2" : s.form}
        aria-busy={busy}
        onSubmit={async (e) => {
          e.preventDefault();
          const result = billingDetails.safeParse(
            Object.fromEntries(new FormData(e.currentTarget)),
          );
          if (!result.success) {
            const field = fields.find(
              ([k]) => k === result.error.issues[0]?.path[0],
            );
            if (!contactId && field) {
              const invalid = e.currentTarget.elements.namedItem(field[0]);
              if (invalid instanceof HTMLInputElement) invalid.focus();
            }
            setNotice("Confira o campo " + (field?.[1] ?? "informado") + ".");
            return;
          }
          setBusy(true);
          setNotice("");
          try {
            const r = await fetch(url, {
              method: contactId ? "PUT" : "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(
                contactId
                  ? result.data
                  : {
                      token,
                      profile: result.data,
                    },
              ),
            });
            if (!r.ok)
              throw new Error(
                r.status === 410
                  ? "Este link expirou ou já foi utilizado. Peça um novo na conversa."
                  : "Não foi possível salvar o cadastro.",
              );
            if (!contactId)
              setWhatsappUrl((await r.json()).whatsappUrl ?? null);
            setDone(true);
            setLink("");
            setNotice("Cadastro salvo.");
            onSaved?.();
            if (!contactId) {
              history.replaceState(
                history.state,
                "",
                location.pathname + location.search,
              );
              window.scrollTo({ top: 0 });
            }
          } catch (err) {
            setNotice(err instanceof Error ? err.message : "Falha ao salvar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {contactId ? (
          <>
            {fields.map(renderField)}
            <div className="sm:col-span-2">
              <Button disabled={busy}>Salvar dados de faturamento</Button>
            </div>
          </>
        ) : (
          <>
            <section className={s.section}>
              <div className={s.sectionHeader}>
                <span className={s.icon}>
                  <ContactRound size={19} aria-hidden />
                </span>
                <h2>Identificação do pagador</h2>
              </div>
              <div className={s.fields}>
                {fields.slice(0, 4).map(renderField)}
              </div>
            </section>
            <section className={s.section}>
              <div className={s.sectionHeader}>
                <span className={s.icon}>
                  <MapPin size={19} aria-hidden />
                </span>
                <h2>Endereço de cobrança</h2>
              </div>
              <div className={s.fields}>{fields.slice(4).map(renderField)}</div>
            </section>
            {notice && (
              <p role="alert" className={s.error}>
                {notice}
              </p>
            )}
            <footer className={s.formFooter}>
              <span>Confira os dados antes de enviar.</span>
              <button type="submit" disabled={busy} className={s.primary}>
                {busy ? "Salvando…" : "Salvar dados de faturamento"}
                <ArrowRight size={16} aria-hidden />
              </button>
            </footer>
          </>
        )}
      </form>
      {!contactId && (
        <aside className={s.aside}>
          <span className={s.icon}>
            <LockKeyhole size={18} aria-hidden />
          </span>
          <h2>Antes de enviar</h2>
          <p>Use o CPF ou CNPJ do pagador e o endereço correspondente.</p>
          <p>
            Este link é individual e vale por 24 horas. Após o envio, você pode
            voltar à conversa.
          </p>
        </aside>
      )}
      {contactId && (
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await fetch(url, { method: "POST" });
              if (!r.ok) throw new Error();
              setLink((await r.json()).url);
              setNotice("Link válido por 24 horas. Envie ao cliente.");
            } catch {
              setNotice("Não foi possível gerar o link.");
            } finally {
              setBusy(false);
            }
          }}
        >
          Gerar link para o cliente
        </Button>
      )}
      {link && (
        <Input
          aria-label="Link de cadastro"
          readOnly
          value={link}
          onFocus={(e) => e.target.select()}
        />
      )}
      {contactId && notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
