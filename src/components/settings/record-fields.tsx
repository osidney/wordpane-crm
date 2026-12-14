"use client";
import { createContext, useContext, useState, useEffect } from "react";
import type { Directory, Preference } from "@/lib/settings-center";
import type { ContactProfile } from "@/lib/contact-profile";
import s from "./center.module.css";
const Catalog = createContext<{ fields: Directory; sources: Directory }>({
  fields: [],
  sources: [],
});
export function FieldCatalog({
  fields,
  sources,
  children,
}: {
  fields: Preference | null;
  sources: Preference | null;
  children: React.ReactNode;
}) {
  return (
    <Catalog.Provider
      value={{
        fields:
          fields?.section === "fields"
            ? fields.value.filter((x) => x.active)
            : [],
        sources:
          sources?.section === "sources"
            ? sources.value.filter((x) => x.active)
            : [],
      }}
    >
      {children}
    </Catalog.Provider>
  );
}
type Values = Record<string, string>;
function Inputs({
  fields,
  values,
  update,
}: {
  fields: Directory;
  values: Values;
  update: (v: Values) => void;
}) {
  return (
    <>
      {fields.map((f) => {
        const choices =
          f.type === "Sim ou não"
            ? ["Sim", "Não"]
            : f.type === "Seleção"
              ? f.options
                  .split(",")
                  .map((x) => x.trim())
                  .filter(Boolean)
              : null;
        const value = values[f.id] ?? "",
          set = (v: string) => update({ ...values, [f.id]: v });
        return (
          <label key={f.id}>
            {f.name}
            {choices ? (
              <select value={value} onChange={(e) => set(e.target.value)}>
                <option value="">Selecione</option>
                {value && !choices.includes(value) && <option>{value}</option>}
                {choices.map((x, i) => (
                  <option key={i}>{x}</option>
                ))}
              </select>
            ) : (
              <input
                type={
                  f.type === "Data"
                    ? "date"
                    : f.type === "Texto"
                      ? "text"
                      : "number"
                }
                maxLength={500}
                step={f.type === "Moeda" ? "0.01" : "any"}
                value={value}
                onChange={(e) => set(e.target.value)}
              />
            )}
          </label>
        );
      })}
    </>
  );
}
export function ContactFields({
  profile,
  update,
}: {
  profile: ContactProfile;
  update: (v: ContactProfile) => void;
}) {
  const { fields, sources } = useContext(Catalog);
  return (
    <>
      {!!sources.length && (
        <label>
          Origem personalizada
          <select
            value={profile.customSource ?? ""}
            onChange={(e) =>
              update({ ...profile, customSource: e.target.value || undefined })
            }
          >
            <option value="">Sem classificação adicional</option>
            {sources.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <Inputs
        fields={fields.filter(
          (x) =>
            x.entity === (profile.kind === "company" ? "Empresas" : "Contatos"),
        )}
        values={profile.customFields ?? {}}
        update={(v) => update({ ...profile, customFields: v })}
      />
    </>
  );
}
export function LeadFields({ id }: { id: string }) {
  const fields = useContext(Catalog).fields.filter(
    (x) => x.entity === "Negociações",
  );
  const url = "/api/pipeline/leads/" + encodeURIComponent(id) + "/fields";
  const [data, set] = useState<{ revision: number; values: Values } | null>(
      null,
    ),
    [message, notice] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    if (!fields.length) return;
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        set(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) notice("Erro ao carregar campos.");
      });
    return () => controller.abort();
  }, [url, fields.length]);
  if (!fields.length) return null;
  async function save() {
    wait(true);
    try {
      const r = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!r.ok) {
        notice(
          r.status === 409
            ? "Dados alterados. Reabra a ficha."
            : "Não foi possível salvar.",
        );
        return;
      }
      set(await r.json());
      notice("Campos salvos.");
    } catch {
      notice("Falha ao salvar.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className={s.page}>
      <h2>Campos personalizados</h2>
      {data && (
        <fieldset disabled={busy} className={s.stack}>
          <Inputs
            fields={fields}
            values={data.values}
            update={(values) => {
              set({ ...data, values });
              notice("");
            }}
          />
          <button className={s.btn} type="button" onClick={save}>
            Salvar campos
          </button>
        </fieldset>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
