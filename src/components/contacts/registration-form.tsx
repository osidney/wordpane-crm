"use client";
import { useEffect, useState } from "react";
import {
  ContactRound,
  MapPin,
  Globe,
  UsersRound,
} from "lucide-react";
import {
  emptyContactProfile,
  socialLabels,
  type ContactProfile,
} from "@/lib/contact-profile";
import {
  registrationLabels,
  type RegistrationField,
} from "@/lib/contact-registration";
import { RegistrationSuccess } from "./registration-success";
import s from "@/components/proposals/proposals.module.css";
type Info = {
  missing: RegistrationField[];
  socials: (keyof typeof socialLabels)[];
  kind: ContactProfile["kind"];
  canChooseKind: boolean;
  canAddPeople: boolean;
};
export function RegistrationForm() {
  const [token,setToken]=useState<string|null>(null);
  useEffect(()=>{
    const update=()=>setToken(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange",update);
    return ()=>window.removeEventListener("hashchange",update);
  },[]);
  return token===null?null:<RegistrationFields key={token} token={token}/>;
}
function RegistrationFields({token}:{token:string}) {
  const [info, setInfo] = useState<Info | null>(null),
    [kind, setKind] = useState<Info["kind"]>("person"),
    [people, setPeople] = useState<number[]>([]),
    [error, setError] = useState(""),
    [whatsappUrl, setWhatsappUrl] = useState<string | null>(null),
    [done, setDone] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/contact-registration", {
      method: "POST",
      signal: c.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (r) => {
        if (!r.ok)
          throw Error(
            "Este link está indisponível. Solicite um novo link à equipe.",
          );
        const data = await r.json();
        setInfo(data);
        setKind(data.kind);
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [token]);
  async function submit(form: HTMLFormElement) {
    if (!info || busy) return;
    const data = new FormData(form),
      value = (k: string) => String(data.get(k) || "").trim();
    const profile = emptyContactProfile();
    profile.kind = kind;
    for (const k of info.missing)
      if (k !== "name" && k !== "phone") profile[k] = value(k);
    for (const k of info.socials) if (value(k)) profile.socials[k] = value(k);
    if (kind === "company")
      profile.people = people.map((i) => ({
        name: value("name" + i),
        email: value("email" + i),
        role: value("role" + i),
        phone: value("phone" + i),
      }));
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/contact-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          submission: { name: value("name"), phone: value("phone"), profile },
        }),
      });
      if (!r.ok)
        throw Error(
          (await r.json()).error?.message || "Não foi possível salvar.",
        );
      setWhatsappUrl((await r.json()).whatsappUrl ?? null);
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function fields(keys: RegistrationField[]) {
    return info?.missing
      .filter((k) => keys.includes(k))
      .map((k) => (
        <label key={k}>
          {registrationLabels[k]}
          <input
            name={k}
            type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
          />
        </label>
      ));
  }
  const identity = fields(["name", "phone", "email", "cpfCnpj"]),
    address = fields([
      "address",
      "addressNumber",
      "complement",
      "province",
      "city",
      "state",
      "country",
      "postalCode",
    ]);
  return (
    <main className={s.registration}>
      <header className={`${s.hero} crm-page-heading`}>
        <div>
          <ContactRound />
          <h1>{done ? "Cadastro atualizado" : "Complete seu cadastro"}</h1>
          <p>
            {done
              ? "Obrigado por completar seu cadastro."
              : "Preencha os dados pendentes para sua proposta ou cobrança."}
          </p>
        </div>
      </header>
      {error && <p role="alert">{error}</p>}
      {done ? (
        <RegistrationSuccess whatsappUrl={whatsappUrl} />
      ) : !info ? (
        !error && <p>Carregando cadastro…</p>
      ) : (
        <form
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(e.currentTarget);
          }}
        >
          <section className={s.panel}>
            <h2>
              <ContactRound /> Identificação
            </h2>
            {info.canChooseKind && (
              <label>
                Tipo de cadastro
                <select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Info["kind"])}
                >
                  <option value="person">Pessoa física</option>
                  <option value="company">Empresa</option>
                </select>
              </label>
            )}
            <div className={s.columns}>{identity}</div>
          </section>
          {!!address?.length && (
            <section className={s.panel}>
              <h2>
                <MapPin /> Endereço
              </h2>
              <div className={s.columns}>{address}</div>
            </section>
          )}
          {(info.socials.length > 0 || info.missing.includes("website")) && (
            <section className={s.panel}>
              <h2>
                <Globe /> Site e redes sociais
              </h2>
              <div className={s.columns}>
                {fields(["website"])}
                {info.socials.map((k) => (
                  <label key={k}>
                    {socialLabels[k]}
                    <input name={k} placeholder="https://" />
                  </label>
                ))}
              </div>
            </section>
          )}
          {kind === "company" && info.canAddPeople && (
            <section className={s.panel}>
              <h2>
                <UsersRound /> Contatos da empresa
              </h2>
              {people.map((i) => (
                <fieldset key={i} className={s.columns}>
                  {(
                    [
                      ["name", "Nome"],
                      ["role", "Cargo"],
                      ["email", "E-mail"],
                      ["phone", "Telefone"],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k}>
                      {label}
                      <input
                        name={k + i}
                        required={k === "name"}
                        type={k === "email" ? "email" : "text"}
                      />
                    </label>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPeople((p) => p.filter((x) => x !== i))}
                  >
                    Remover pessoa
                  </button>
                </fieldset>
              ))}
              <button
                className={s.secondary}
                type="button"
                disabled={people.length >= 40}
                onClick={() => setPeople((p) => [...p, Math.max(0, ...p) + 1])}
              >
                Adicionar pessoa
              </button>
            </section>
          )}
          <button className={s.primary} disabled={busy}>
            {busy ? "Salvando…" : "Salvar cadastro"}
          </button>
        </form>
      )}
    </main>
  );
}
