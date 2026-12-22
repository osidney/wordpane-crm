"use client";

import { MaskedInput } from "@/components/ui/masked-input";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, ChevronDown, CircleAlert, ContactRound, Globe, LoaderCircle, LockKeyhole, MapPin, Plus, Trash2, UsersRound } from "lucide-react";
import { BrandLogo, type BrandingMark } from "@/components/brand-mark";
import { emptyContactProfile, socialLabels, type ContactProfile } from "@/lib/contact-profile";
import { registrationLabels, type RegistrationField } from "@/lib/contact-registration";
import { normalizeLookupCode, lookupFields, type LookupField, type LookupValues } from "@/lib/contact-lookup";
import { LookupFeedback, useContactLookup } from "./contact-lookup";
import { RegistrationSuccess } from "./registration-success";
import s from "./registration-form.module.css";

type Info = {
  marketing?: boolean;
  missing: RegistrationField[];
  socials: (keyof typeof socialLabels)[];
  kind: ContactProfile["kind"];
  canChooseKind: boolean;
  canAddPeople: boolean;
};

const addressFields: RegistrationField[] = [
  "postalCode", "address", "addressNumber", "complement", "province", "city", "state", "country",
];
const autocomplete: Partial<Record<RegistrationField, string>> = {
  name: "name", phone: "tel", email: "email", website: "url", companyName: "organization",
  postalCode: "postal-code", address: "address-line1", complement: "address-line2",
  province: "address-level3", city: "address-level2", state: "address-level1", country: "country-name",
};

function Section({ id, icon: Icon, title, children }: {
  id: string; icon: typeof ContactRound; title: string; children: ReactNode;
}) {
  return <section id={id} aria-labelledby={id + "-title"} className={s.section}>
    <div className={s.sectionHeader}>
      <span className={s.icon}><Icon size={19} aria-hidden /></span>
      <h2 id={id + "-title"}>{title}</h2>
    </div>
    {children}
  </section>;
}

export function RegistrationForm({ branding }: { branding: BrandingMark }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setToken(window.location.hash.slice(1));
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);

  return <main className={s.page}>
    <div className={s.frame}>
      <header className={s.masthead}>
        <BrandLogo branding={branding} />
        <span className={s.privateLabel}><LockKeyhole size={14} aria-hidden /> Link individual</span>
      </header>
      {token === null ? <p className={s.status} role="status">Carregando cadastro…</p>
        : <RegistrationFields key={token} token={token} />}
    </div>
  </main>;
}

function RegistrationFields({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [kind, setKind] = useState<Info["kind"]>("person");
  const [values, setValues] = useState<Partial<Record<RegistrationField, string>>>({});
  const [people, setPeople] = useState<number[]>([]);
  const [error, setError] = useState("");
  const [whatsappUrl, setWhatsappUrl] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const allowed = info?.missing.filter((field): field is LookupField => lookupFields.some(key => key === field));
  const lookup = useContactLookup({ token, values,
    allowed: allowed ?? [],
    apply: (patch: LookupValues) => setValues(current => ({ ...current, ...patch })),
  });

  useEffect(() => {
    const controller = new AbortController();
    if (!/^[\w-]{43}$/.test(token)) {
      setError("Este link está indisponível. Solicite um novo link à equipe.");
      return;
    }
    void fetch("/api/contact-registration", {
      method: "POST", signal: controller.signal,
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
    }).then(async response => {
      if (!response.ok) throw Error("Este link está indisponível. Solicite um novo link à equipe.");
      const data = await response.json() as Info;
      setInfo(data);
      setKind(data.kind);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure instanceof TypeError ? "Não foi possível carregar o cadastro. Confira sua conexão e atualize a página." : failure.message); });
    return () => controller.abort();
  }, [token]);

  async function submit(form: HTMLFormElement) {
    if (!info || busy || lookup.loading) return;
    const data = new FormData(form);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const profile = emptyContactProfile();
    profile.kind = kind;
    for (const key of info.missing)
      if (key !== "name" && key !== "phone") profile[key] = value(key);
    for (const key of info.socials) if (value(key)) profile.socials[key] = value(key);
    if (kind === "company")
      profile.people = people.map(index => ({
        name: value("name" + index), email: value("email" + index),
        role: value("role" + index), phone: value("phone" + index),
      }));
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/contact-registration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, submission: { marketing: data.has("marketing"), name: value("name"), phone: value("phone"), profile } }),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error?.message || "Não foi possível salvar.");
      setWhatsappUrl(result.whatsappUrl ?? null);
      history.replaceState(history.state, "", location.pathname + location.search);
      setDone(true);
      window.scrollTo({ top: 0 });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar.");
    } finally { setBusy(false); }
  }

  function field(key: RegistrationField) {
    const id = "registro-" + key;
    const label = key === "cpfCnpj" ? kind === "company" ? "CNPJ" : "CPF"
      : key === "name" && kind === "company" ? "Nome do contato ou nome fantasia" : registrationLabels[key];
    const code = values[key] ?? "";
    const lookupType = key === "postalCode" ? "cep" : key === "cpfCnpj" && kind === "company" ? "cnpj" : undefined;
    return <div key={key} className={s.field}>
      <label htmlFor={id}>{label}</label>
      <MaskedInput id={id} name={key} mask={key === "phone" ? "international" : key === "cpfCnpj" ? (kind === "company" ? "cnpj" : "document") : undefined}
        type={key === "email" ? "email" : key === "phone" ? "tel" : "text"}
        inputMode={key === "postalCode" || (key === "cpfCnpj" && kind === "person") ? "numeric" : undefined}
        spellCheck={key === "cpfCnpj" || key === "postalCode" ? false : undefined}
        autoCapitalize={key === "cpfCnpj" ? "characters" : undefined}
        maxLength={key === "cpfCnpj" ? 20 : key === "postalCode" ? 16 : key === "companyName" || key === "name" ? 120 : undefined}
        placeholder={key === "postalCode" ? "00000-000" : key === "cpfCnpj" ? kind === "company" ? "00.000.000/0000-00" : "000.000.000-00" : undefined}
        autoComplete={autocomplete[key]}
        value={code}
        onChange={event => {
          const value = event.target.value;
          lookup.manual(key);
          setValues(current => ({ ...current, [key]: value }));
          if (key === "postalCode") lookup.run("cep", value);
          if (key === "cpfCnpj" && (kind === "company" || (info?.canChooseKind && normalizeLookupCode("cnpj", value).length === 14))) {
            if (kind !== "company") setKind("company");
            lookup.run("cnpj", value);
          }
        }} />
      {lookupType && <LookupFeedback kind={lookupType} value={code} status={lookup.status[lookupType]}
        onRetry={() => lookup.run(lookupType, code, true)} />}
    </div>;
  }

  const identity = (["cpfCnpj", "companyName", "name", "email", "phone"] as const).filter(key =>
    info?.missing.includes(key) && (key !== "companyName" || kind === "company"));
  const address = addressFields.filter(key => info?.missing.includes(key));
  const socials = !!info && (info.socials.length > 0 || info.missing.includes("website"));
  const contacts = info?.canAddPeople && kind === "company";
  const hasIdentity = !!info?.canChooseKind || identity.length > 0;

  return <>
    <header className={s.hero}>
      <span className={s.heroIcon}><ContactRound size={20} aria-hidden /></span>
      <div>
        <h1>{done ? "Cadastro atualizado" : "Complete seu cadastro"}</h1>
        <p>{done ? "Obrigado por completar seu cadastro." : "Confira as informações para a equipe continuar seu atendimento."}</p>
      </div>
    </header>
    {done ? <RegistrationSuccess whatsappUrl={whatsappUrl} /> : !info ? (
      <p className={s.status} role={error ? "alert" : "status"}>
        {error ? <CircleAlert size={20} aria-hidden /> : <LoaderCircle className="animate-spin" size={20} aria-hidden />}
        {error || "Carregando cadastro…"}
      </p>
    ) : (
      <div className={s.layout}>
        <form className={s.form} onSubmit={event => { event.preventDefault(); void submit(event.currentTarget); }} aria-busy={busy}>
          {hasIdentity && <Section id="identificacao" icon={ContactRound} title="Identificação">
            {info.canChooseKind && <fieldset className={s.typePicker}>
              <legend>Tipo de cadastro</legend>
              {([["person", "Pessoa física"], ["company", "Empresa"]] as const).map(([value, label]) =>
                <label className={s.typeChoice} key={value}>
                  <input type="radio" name="registration-kind" value={value} checked={kind === value}
                    onChange={() => { lookup.cancel("cnpj"); setKind(value); }} />
                  <span>{label}</span>
                </label>)}
            </fieldset>}
            {identity.length > 0 && <div className={s.fields}>{identity.map(field)}</div>}
          </Section>}
          {address.length > 0 && <Section id="endereco" icon={MapPin} title="Endereço">
            <div className={s.fields}>{address.map(field)}</div>
          </Section>}
          {socials && <details id="redes" className={s.optional}>
            <summary><span className={s.icon}><Globe size={19} aria-hidden /></span><span>Site e redes sociais</span><small>Opcional</small><ChevronDown size={16} aria-hidden /></summary>
            <div className={s.fields}>
              {info.missing.includes("website") && field("website")}
              {info.socials.map(key => <div className={s.field} key={key}>
                <label htmlFor={"registro-" + key}>{socialLabels[key]}</label>
                <input id={"registro-" + key} name={key} inputMode="url" placeholder="https://" />
              </div>)}
            </div>
          </details>}
          {contacts && <details id="pessoas" className={s.optional}>
            <summary><span className={s.icon}><UsersRound size={19} aria-hidden /></span><span>Contatos da empresa</span><small>Opcional</small><ChevronDown size={16} aria-hidden /></summary>
            {people.map(index => <fieldset key={index} className={s.person}>
              <legend>Pessoa de contato</legend>
              <div className={s.fields}>{([["name", "Nome"], ["role", "Cargo"], ["email", "E-mail"], ["phone", "Telefone"]] as const)
                .map(([key, label]) => <div className={s.field} key={key}>
                  <label htmlFor={key + index}>{label}</label>
                  <MaskedInput id={key + index} name={key + index} required={key === "name"}
                    type={key === "email" ? "email" : key === "phone" ? "tel" : "text"} />
                </div>)}</div>
              <button className={s.remove} type="button" onClick={() => setPeople(current => current.filter(person => person !== index))}>
                <Trash2 size={14} aria-hidden /> Remover pessoa
              </button>
            </fieldset>)}
            <button className={s.secondary} type="button" disabled={people.length >= 40}
              onClick={() => setPeople(current => [...current, Math.max(0, ...current) + 1])}>
              <Plus size={16} aria-hidden /> Adicionar pessoa
            </button>
          </details>}
          {error && <p className={s.error} role="alert"><CircleAlert size={18} aria-hidden />{error}</p>}
          {info.marketing && <label className={s.consent}>
            <input className="mt-1 accent-primary" type="checkbox" name="marketing"/>
            Quero receber novidades e ofertas desta empresa pelo WhatsApp. Posso responder SAIR a qualquer momento.
          </label>}
          <footer className={s.formFooter}>
            <span>Confira os dados antes de enviar.</span>
            <button className={s.primary} type="submit" disabled={busy || lookup.loading}>
              {busy ? "Salvando…" : lookup.loading ? "Consultando dados…" : "Salvar cadastro"}
              {!busy && !lookup.loading && <ArrowRight size={18} aria-hidden />}
            </button>
          </footer>
        </form>
        <aside className={s.aside} aria-label="Orientações do cadastro">
          <span className={s.icon}><LockKeyhole size={18} aria-hidden /></span>
          <h2>Depois de enviar</h2>
          <p>A equipe recebe as informações pelo CRM. Depois de salvar, você pode voltar ao atendimento.</p>
          {(info.missing.includes("cpfCnpj") || info.missing.includes("postalCode")) &&
            <p>Preencha o CNPJ ou o CEP para consultar os dados disponíveis e revise o resultado.</p>}
        </aside>
      </div>
    )}
  </>;
}
