"use client";
import { useState } from "react";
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
export function ProfileForm({
  contactId,
  initial,
  linkedPortal = false,
  onSaved,
}: {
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
  if (done && !contactId)
    return <RegistrationSuccess whatsappUrl={whatsappUrl} />;
  return (
    <div className="space-y-4">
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
                }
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
                "Confira os dados sugeridos, complete os campos em branco e salve o cadastro."
              );
            } catch (e) {
              setNotice(
                e instanceof Error
                  ? e.message
                  : "Falha ao consultar a área do cliente."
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
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const result = billingDetails.safeParse(
            Object.fromEntries(new FormData(e.currentTarget))
          );
          if (!result.success) {
            const field = fields.find(
              ([k]) => k === result.error.issues[0]?.path[0]
            );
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
                      token: window.location.hash.slice(1),
                      profile: result.data,
                    }
              ),
            });
            if (!r.ok)
              throw new Error(
                r.status === 410
                  ? "Este link expirou ou já foi utilizado. Peça um novo na conversa."
                  : "Não foi possível salvar o cadastro."
              );
            if (!contactId) setWhatsappUrl((await r.json()).whatsappUrl ?? null);
            setDone(true);
            setLink("");
            setNotice("Cadastro salvo.");
            onSaved?.();
            if (!contactId) history.replaceState(null, "", location.pathname);
          } catch (err) {
            setNotice(err instanceof Error ? err.message : "Falha ao salvar.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {fields.map(([key, label]) => (
          <label key={key} className="text-sm">
            {label}
            <Input mask={key === "cpfCnpj" ? "document" : undefined}
              name={key}
              type={
                key === "email" ? "email" : key === "phone" ? "tel" : "text"
              }
              required={key !== "complement"}
              maxLength={key === "state" ? 2 : 254}
              value={values[key] ?? ""}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
            />
          </label>
        ))}
        <div className="sm:col-span-2">
          <Button disabled={busy}>Salvar dados de faturamento</Button>
        </div>
      </form>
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
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
    </div>
  );
}
