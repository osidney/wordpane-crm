"use client";
import {MarketingOrigin} from "@/components/marketing-origin"
import {ContactFields} from "@/components/settings/record-fields"
import { MaskedInput } from "@/components/ui/masked-input";
import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Building2,
  ClipboardList,
  ContactRound,
  ExternalLink,
  Globe,
  Mail,
  MapPin,
  Phone,
  Plus,
  Trash2,
  Users,
  Workflow,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  contactProfileSchema,
  contactPhone,
  emptyContactProfile,
  socialLabels,
  webLink,
  type ContactProfile,
} from "@/lib/contact-profile";
import type { ContactDto, SourceValue, StageDto } from "@/lib/types";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { CustomerAvatar } from "@/components/inbox/customer-avatar";
import { ProspectContactLinks } from "@/components/prospecting/contact-links";
import { FencePanel } from "@/components/clientfence/panel";
import { useProposalsEnabled } from "@/components/proposals/module-context";
import {fillPortalProfile} from "@/lib/fence-profile";
import {RegistrationLink} from "./registration-link";
import { CONTACT_ATTENDANCE_TITLE, ContactAttendanceFields } from "@/components/ficha-panel";
import { formatBirthDate, maskBirthDateInput, parseBirthDateInput } from "@/lib/birthday";
import { normalizeLookupCode } from "@/lib/contact-lookup";
import { LookupFeedback, useContactLookup } from "./contact-lookup";
import { useMobileDialog } from "../ui/use-mobile-dialog";
import { SectionPicker } from "../ui/section-picker";
import { useModalDialog } from "@/components/ui/crm-dialog";
import { RegistrationSummary, type RegistrationData } from "./registration-summary";
import s from "./profile-dialog.module.css";
import { ContactMarketing } from "@/components/email-marketing/contact";
import { ProfileIntelligence } from "@/components/intelligence/customer";

type Props = {
  services?: boolean;
  intelligence?: boolean;
  showRegistration?: boolean;
  contact?: Pick<ContactDto,"id"|"name"|"phone"> & Partial<Pick<ContactDto,"notes"|"aiPaused"|"channel">>;
  billing?: boolean;
  onClose: () => void;
  initialStageId?: string;
  onSaved: (id: string, leadId?: string) => void;
  onExisting?: (id: string) => void;
};
type Page = "received" | "identity" | "address" | "networks" | "people" | "attendance" | "crm";
type Field =
  | "postalCode"
  | "address"
  | "addressNumber"
  | "complement"
  | "province"
  | "city"
  | "state"
  | "country";
const addressFields: [Field, string][] = [
  ["postalCode", "CEP"],
  ["address", "Logradouro"],
  ["addressNumber", "Número"],
  ["complement", "Complemento"],
  ["province", "Bairro"],
  ["city", "Cidade"],
  ["state", "Estado / UF"],
  ["country", "País"],
];
const emailError = "Informe um e-mail válido ou deixe o campo em branco.";
const sources = {
  referido: "Indicação",
  organico: "Conteúdo orgânico",
  conocido: "Conhecido",
  anuncio: "Anúncio",
  otro: "Outro",
};
function FieldLabel({
  label,
  children,
  feedback,
  full = false,
}: {
  label: string;
  children: ReactNode;
  feedback?: ReactNode;
  full?: boolean;
}) {
  const field = <label className={s.field + (full && !feedback ? " " + s.full : "")}>
    <span>{label}</span>
    {children}
  </label>;
  return feedback ? <div className={full ? s.full : undefined}>{field}{feedback}</div> : field;
}
function Shortcut({ value, label }: { value: string; label: string }) {
  const url = webLink.safeParse(value);
  return url.success && url.data ? (
    <a href={url.data} target="_blank" rel="noopener noreferrer">
      {label}
      <ExternalLink size={13} />
    </a>
  ) : null;
}

export function ProfileDialog({
  services,
  intelligence,
  initialStageId,
  showRegistration,
  contact,
  billing,
  onClose,
  onSaved,
  onExisting,
}: Props) {
  const dialog = useModalDialog();
  useMobileDialog(dialog);
  const contactId = contact?.id;
  const [receivedData, setReceivedData] = useState<RegistrationData | null>(null);
  const [page, setPage] = useState<Page>(showRegistration ? "received" : "identity");
  const [profile, setProfile] = useState(emptyContactProfile);
  const [editedBirthday, setEditedBirthday] = useState<string | null>(null);
  const [birthdayInvalid, setBirthdayInvalid] = useState(false);
  const birthdayHint = useId();
  const birthdayValue = editedBirthday ?? formatBirthDate(profile.birthDate);
  const [name, setName] = useState(contact?.name ?? "");
  const [phone, setPhone] = useState(contact?.phone ?? "");
  const [notes, setNotes] = useState(contact?.notes ?? "");
  const [paused, setPaused] = useState(contact?.aiPaused ?? false);
  const [revision, setRevision] = useState("");
  const [source, setSource] = useState<SourceValue>("referido");
  const [account, setAccount] = useState("");
  const [stage, setStage] = useState("");
  const [funnels, setFunnels] = useState<{ id: string; name: string }[]>([]);
  const [stages, setStages] = useState<StageDto[]>([]);
  const [accounts, setAccounts] = useState<{ key: string; name: string }[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [existing, setExisting] = useState("");
  const proposalsEnabled = useProposalsEnabled();
  const lookup = useContactLookup({
    values: { ...profile, name },
    apply: ({ name: suggestedName, ...patch }) => {
      if (suggestedName) setName(suggestedName);
      setProfile(current => ({ ...current, ...patch }));
    },
  });
  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      setLoading(true);
      try {
        if (contactId) {
          const res = await fetch(
            "/api/contacts/" + encodeURIComponent(contactId) + "/profile",
            { signal: abort.signal, cache: "no-store" },
          );
          if (!res.ok)
            throw Error(
              "Não foi possível carregar a ficha. Feche e abra o contato novamente.",
            );
          const data = await res.json();
          if (showRegistration) setReceivedData(data);
          setProfile(data.profile);
          setEditedBirthday(null);
          setBirthdayInvalid(false);
          setRevision(data.revision);
          setName(data.contact.name);
          setPhone(data.contact.phone ?? "");
          setNotes(data.contact.notes ?? "");
          setPaused(data.contact.aiPaused);
        } else {
          const [stageRes, accountRes] = await Promise.all([
            fetch("/api/pipeline/stages?include=funnels", { signal: abort.signal }),
            fetch("/api/settings/uazapi", { signal: abort.signal }),
          ]);
          if (!stageRes.ok) throw Error("Não foi possível carregar as etapas.");
          const pipeline: { stages: StageDto[]; funnels: { id: string; name: string }[] } = await stageRes.json();
          setStages(pipeline.stages.filter(stage => stage.kind === "open"));
          setFunnels(pipeline.funnels);
          if (initialStageId && !pipeline.stages.some(s => s.kind === "open" && s.id === initialStageId))
            throw Error("A etapa escolhida não está mais disponível. Atualize o funil.");
          setStage(initialStageId ?? "");
          if (accountRes.ok) {
            const rows: { key: string; name: string }[] =
              (await accountRes.json()).accounts ?? [];
            setAccounts(rows);
            setAccount(
              rows.find((v) => v.key === "principal")?.key ??
                rows[0]?.key ??
                "",
            );
          }
        }
      } catch (e) {
        if (!abort.signal.aborted) setError((e as Error).message);
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => abort.abort();
  }, [contactId, showRegistration, initialStageId]);
  function field<K extends keyof ContactProfile>(
    key: K,
    value: ContactProfile[K],
  ) {
    lookup.manual(key);
    setProfile((prev) => ({ ...prev, [key]: value }));
  }
  async function save() {
    if (saving || loading || lookup.loading) return;
    setExisting("");
    setError("");
    const birthday = parseBirthDateInput(profile.kind === "person" ? birthdayValue : "");
    if (!birthday.success) {
      setPage("identity");
      setBirthdayInvalid(true);
      setError("Informe uma data de nascimento válida no formato DD/MM ou DD/MM/AAAA.");
      return;
    }
    const parsed = contactProfileSchema.safeParse({ ...profile, birthDate: birthday.data });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      const key = String(issue.path[0]);
      setPage(
        key === "people"
          ? "people"
          : key === "socials" || key === "website"
            ? "networks"
            : addressFields.some(([k]) => k === key)
              ? "address"
              : "identity",
      );
      setError(key === "email" ? emailError : issue.message);
      return;
    }
    const number = contactPhone.safeParse(phone);
    if (!number.success || (!contact && !number.data)) {
      setPage("identity");
      setError("Informe o telefone com DDI e DDD.");
      return;
    }
    if (!contact && initialStageId && !stages.some(option => option.id === stage)) {
      setPage("identity");
      setError("Escolha uma etapa aberta para criar a negociação.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(
        contact
          ? "/api/contacts/" + encodeURIComponent(contact.id) + "/profile"
          : "/api/contacts",
        {
          method: contact ? "PUT" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            phone: number.data,
            notes,
            profile: parsed.data,
            ...(contact
              ? { aiPaused: paused, revision }
              : {
                  accountKey: account || undefined,
                  stageId: stage || undefined,
                  source,
                }),
          }),
        },
      );
      const data = await res.json();
      if (!res.ok) {
        if (data.contact?.id) setExisting(data.contact.id);
        throw Error(
          data.error?.message ?? "Não foi possível salvar o contato.",
        );
      }
      onSaved(data.contact.id, data.lead?.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const tabs = [
    ...(showRegistration ? [{key: "received", label: "Dados enviados", Icon: ClipboardList}] : []),
    { key: "identity", label: "Cadastro", Icon: ContactRound },
    { key: "address", label: "Endereço", Icon: MapPin },
    { key: "networks", label: "Presença digital", Icon: Globe },
    ...(profile.kind === "company"
      ? [{ key: "people", label: "Pessoas", Icon: Users }]
      : []),
    ...(contact ? [
      { key: "attendance", label: CONTACT_ATTENDANCE_TITLE, Icon: ClipboardList },
      { key: "crm", label: "CRM", Icon: Workflow },
    ] : []),
  ];
  const updatePerson = (
    index: number,
    key: keyof ContactProfile["people"][number],
    value: string,
  ) =>
    setProfile((prev) => ({
      ...prev,
      people: prev.people.map((p, i) =>
        i === index ? { ...p, [key]: value } : p,
      ),
    }));
  return (
    <dialog
      ref={dialog}
      className={s.dialog}
      aria-labelledby="contact-profile-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!saving) onClose();
      }}
    >
      <div className={s.frame}>
        <header className={`${s.hero} crm-brand-band crm-light-heading`}>
          {contact?.channel==="instagram" ? <CustomerAvatar seed={contact.id} name={contact.name} channel="instagram" size="lg" /> : <span className={`${s.avatar} crm-band-icon`} aria-hidden>
            {profile.kind === "company" ? <Building2 /> : <ContactRound />}
          </span>}
          <div className="min-w-0 flex-1">
            <small className="crm-band-muted">{contact ? "Ficha do contato" : initialStageId ? "Funil de vendas · Novo contato" : "Contatos"}</small>
            <h2 id="contact-profile-title">
              {contact ? contact.name : initialStageId ? "Nova negociação" : "Novo contato"}
            </h2>
          </div>
          <Button
            variant="outline"
            size="icon"
            className="crm-band-button size-8 shrink-0 rounded-full"
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar ficha"
          >
            <X size={16} />
          </Button>
        </header>
        <SectionPicker<Page> mobileOnly label="Seção da ficha" value={page} onChange={setPage}
          options={tabs.map(({key,label,Icon})=>({value:key as Page,label,icon:Icon}))}>
        <nav className={s.tabs} aria-label="Seções da ficha">
          {tabs.map(({ key, label, Icon }) => (
            <button
              type="button"
              key={key}
              aria-pressed={key === page}
              onClick={() => setPage(key as Page)}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </nav>
        </SectionPicker>
        <div key={page} className={s.content}>
          {loading ? (
            <p role="status">Carregando ficha…</p>
          ) : page === "received" ? (
            receivedData && <RegistrationSummary data={receivedData} />
          ) : page === "identity" ? (
            <div className={s.section}>
              {contact && services && <Link className="inline-flex min-h-10 items-center gap-2 rounded-xl border bg-card px-3 text-sm font-semibold text-primary" href={"/contatos/servicos?contato=" + encodeURIComponent(contact.id)}>Serviços e negócios →</Link>}
              {contact && <MarketingOrigin key={contact.id} id={contact.id}/>}
              {contact && (
                <FencePanel
                  key={contact.id}
                  id={contact.id}
                  name={contact.name}
                  renderRegistration={() => <RegistrationLink id={contact.id} phone={phone} />}
                  onProfileCompleted={changes => {
                    if (revision !== changes.previousRevision) throw Error("Cadastro atualizado. Reabra a ficha para revisar as alterações simultâneas.");
                    setProfile(current => fillPortalProfile(current, changes.patch).profile);
                    setPhone(current => current || changes.phone);
                    setRevision(changes.revision);
                  }}
                />
              )}
              {contact && (
                <div className={s.tools}>
                  {profile.email && (
                    <a href={"mailto:" + profile.email}>
                      <Mail size={14} />
                      E-mail
                    </a>
                  )}
                  {phone && (
                    <a href={"tel:+" + phone.replace(/\D/g, "")}>
                      <Phone size={14} />
                      Ligar
                    </a>
                  )}
                  <Shortcut value={profile.website} label="Site" />
                  {Object.entries(socialLabels).map(([key, label]) => (
                    <Shortcut
                      key={key}
                      label={label}
                      value={
                        profile.socials[key as keyof typeof socialLabels] ?? ""
                      }
                    />
                  ))}
                </div>
              )}
              {!contact && (
                <p className="text-sm text-text-2">
                  Apenas nome e WhatsApp são obrigatórios. A etapa inicial pode ficar no padrão.
                </p>
              )}
              <div className={s.grid}>
                <FieldLabel label="Tipo de contato">
                  <select
                    value={profile.kind}
                    onChange={(e) => {
                      if (
                        e.target.value === "person" &&
                        profile.people.length
                      ) {
                        setError(
                          "Remova os contatos adicionais antes de alterar para pessoa física.",
                        );
                        return;
                      }
                      lookup.cancel("cnpj");
                      field("kind", e.target.value as ContactProfile["kind"]);
                      if (e.target.value === "company") {
                        field("birthDate", null);
                        setEditedBirthday("");
                        setBirthdayInvalid(false);
                      }
                      setError("");
                    }}
                  >
                    <option value="person">Pessoa física</option>
                    <option value="company">Empresa</option>
                  </select>
                </FieldLabel>
                <FieldLabel
                  label={
                    profile.kind === "company"
                      ? "Nome do contato ou nome fantasia"
                      : "Nome completo"
                  }
                >
                  <input
                    required
                    maxLength={120}
                    value={name}
                    onChange={(e) => { lookup.manual("name"); setName(e.target.value); }}
                    autoComplete="off"
                  />
                </FieldLabel>
                <FieldLabel label={contact ? "Telefone com DDI e DDD" : "WhatsApp com DDI e DDD"}>
                  <MaskedInput mask="international"
                    required={!contact}
                    type="tel"
                    placeholder="+55 (11) 99999-9999"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </FieldLabel>
                <FieldLabel label="E-mail">
                  <input
                    type="email"
                    maxLength={254}
                    value={profile.email}
                    aria-invalid={error === emailError || undefined}
                    onChange={(e) => {
                      if (error === emailError) setError("");
                      field("email", e.target.value);
                    }}
                  />
                </FieldLabel>
                {profile.kind === "person" && (
                  <FieldLabel
                    label="Data de nascimento"
                    feedback={<p id={birthdayHint} className="mt-1 text-xs text-text-2">O ano é opcional.</p>}
                  >
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="bday"
                      placeholder="DD/MM/AAAA"
                      value={birthdayValue}
                      aria-describedby={birthdayHint}
                      aria-invalid={birthdayInvalid || undefined}
                      onChange={(event) => {
                        setEditedBirthday(maskBirthDateInput(event.target.value));
                        if (birthdayInvalid) {
                          setBirthdayInvalid(false);
                          setError("");
                        }
                      }}
                    />
                  </FieldLabel>
                )}
                <FieldLabel label={profile.kind === "company" ? "CNPJ" : "CPF"} feedback={profile.kind === "company" &&
                  <LookupFeedback kind="cnpj" value={profile.cpfCnpj} status={lookup.status.cnpj}
                    onRetry={() => lookup.run("cnpj", profile.cpfCnpj, true)} />}>
                  <MaskedInput mask={profile.kind === "company" ? "cnpj" : "document"}
                    inputMode={profile.kind === "company" ? "text" : "numeric"}
                    spellCheck={false}
                    autoCapitalize="characters"
                    maxLength={20}
                    value={profile.cpfCnpj}
                    onChange={(event) => {
                      const value = event.target.value;
                      field("cpfCnpj", value);
                      if (profile.kind === "company" || normalizeLookupCode("cnpj", value).length === 14) {
                        if (profile.kind !== "company") {
                          field("kind", "company");
                          field("birthDate", null);
                          setEditedBirthday("");
                          if (birthdayInvalid) setError("");
                          setBirthdayInvalid(false);
                        }
                        lookup.run("cnpj", value);
                      }
                    }}
                  />
                </FieldLabel>
                {profile.kind === "company" && <FieldLabel label="Razão social cadastrada" full>
                  <input value={profile.companyName} maxLength={120}
                    onChange={event => field("companyName", event.target.value)} />
                </FieldLabel>}
                {!contact && (
                  <>
                    <FieldLabel label="Origem">
                      <select
                        value={source}
                        onChange={(e) =>
                          setSource(e.target.value as SourceValue)
                        }
                      >
                        {Object.entries(sources).map(([v, label]) => (
                          <option key={v} value={v}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </FieldLabel>
                    <FieldLabel label="Etapa inicial">
                      <select
                        value={stage}
                        onChange={(e) => setStage(e.target.value)}
                      >
                        {initialStageId
                          ? <option value="" disabled>Escolha a etapa inicial</option>
                          : <option value="">{funnels[0] ? "Padrão · " + funnels[0].name : "Funil de vendas padrão"}</option>}
                        {funnels.map(funnel => {
                          const options = stages.filter(option => (option.funnelId ?? "principal") === funnel.id);
                          return options.length > 0 && (
                            <optgroup key={funnel.id} label={funnel.name}>
                              {options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
                            </optgroup>
                          );
                        })}
                      </select>
                    </FieldLabel>
                    {accounts.length > 0 && (
                      <FieldLabel label="Conta WhatsApp">
                        <select
                          value={account}
                          onChange={(e) => setAccount(e.target.value)}
                        >
                          {accounts.map((v) => (
                            <option key={v.key} value={v.key}>
                              {v.name}
                            </option>
                          ))}
                        </select>
                      </FieldLabel>
                    )}
                  </>
                )}
                <ContactFields profile={profile} update={setProfile}/>
                <FieldLabel label="Notas" full>
                  <textarea
                    rows={3}
                    maxLength={4000}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </FieldLabel>
              </div>
              {!contact && !stages.length && (
                <p className="text-sm text-warning-text">
                  Crie uma etapa aberta no funil de vendas para cadastrar o contato.
                </p>
              )}
            </div>
          ) : page === "address" ? (
            <div className={s.grid}>
              {addressFields.map(([key, label]) => (
                <FieldLabel key={key} label={label} full={key === "address"} feedback={key === "postalCode" &&
                  <LookupFeedback kind="cep" value={profile.postalCode} status={lookup.status.cep}
                    onRetry={() => lookup.run("cep", profile.postalCode, true)} />}>
                  <input
                    value={profile[key]}
                    inputMode={key === "postalCode" ? "numeric" : undefined}
                    autoComplete={key === "postalCode" ? "postal-code" : undefined}
                    onChange={(event) => {
                      const value = event.target.value;
                      field(key, value);
                      if (key === "postalCode") lookup.run("cep", value);
                    }}
                  />
                </FieldLabel>
              ))}
            </div>
          ) : page === "networks" ? (
            <div className={s.grid}>
              <FieldLabel label="Site" full>
                <input
                  placeholder="https://empresa.com.br"
                  value={profile.website}
                  onChange={(e) => field("website", e.target.value)}
                />
              </FieldLabel>
              {Object.entries(socialLabels).map(([k, label]) => {
                const key = k as keyof typeof socialLabels;
                return (
                  <FieldLabel key={key} label={label}>
                    <input
                      placeholder="Link do perfil"
                      value={profile.socials[key] ?? ""}
                      onChange={(e) =>
                        field("socials", {
                          ...profile.socials,
                          [key]: e.target.value,
                        })
                      }
                    />
                  </FieldLabel>
                );
              })}
            </div>
          ) : page === "people" ? (
            <div className={s.section}>
              {!profile.people.length && (
                <p className="text-sm text-text-2">
                  Cadastre as pessoas com quem sua equipe fala nesta empresa.
                </p>
              )}
              {profile.people.map((p, i) => (
                <section className={s.person} key={i}>
                  <header>
                    <strong>{p.name || "Contato adicional"}</strong>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={"Remover contato adicional " + (i + 1)}
                      onClick={() =>
                        field(
                          "people",
                          profile.people.filter((_, n) => n !== i),
                        )
                      }
                    >
                      <Trash2 size={15} />
                    </Button>
                  </header>
                  <div className={s.grid}>
                    {(
                      [
                        ["name", "Nome"],
                        ["role", "Cargo ou área"],
                        ["email", "E-mail"],
                        ["phone", "Telefone com DDI"],
                      ] as const
                    ).map(([k, label]) => (
                      <FieldLabel key={k} label={label}>
                        <MaskedInput mask={k === "phone" ? "international" : undefined}
                          type={
                            k === "email"
                              ? "email"
                              : k === "phone"
                                ? "tel"
                                : "text"
                          }
                          value={p[k]}
                          onChange={(e) => updatePerson(i, k, e.target.value)}
                        />
                      </FieldLabel>
                    ))}
                  </div>
                  {contact && (p.email || p.phone) && (
                    <div className={s.tools + " mt-3"}>
                      {p.email && (
                        <a href={"mailto:" + p.email}>
                          <Mail size={14} />
                          E-mail
                        </a>
                      )}
                      {p.phone && (
                        <a href={"tel:+" + p.phone.replace(/\D/g, "")}>
                          <Phone size={14} />
                          Ligar
                        </a>
                      )}
                    </div>
                  )}
                </section>
              ))}
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                disabled={profile.people.length >= 40}
                onClick={() =>
                  field("people", [
                    ...profile.people,
                    { name: "", role: "", email: "", phone: "" },
                  ])
                }
              >
                <Plus size={15} />
                Adicionar pessoa
              </Button>
            </div>
          ) : page === "attendance" && contact ? (
            <div className={s.section}>
              <p className="text-xs text-text-2">As alterações nesta aba são salvas ao adicionar, editar ou remover um dado.</p>
              <ContactAttendanceFields key={contact.id} contactId={contact.id} />
            </div>
          ) : (
            contact && (
              <div className={s.section}>
                <div className={s.tools}>
                  {billing && (
                    <Link href={"/contacts/" + contact.id + "/faturamento"}>
                      Dados de faturamento
                    </Link>
                  )}
                  {proposalsEnabled && (
                    <Link
                      href={
                        "/propostas?contactId=" + encodeURIComponent(contact.id)
                      }
                    >
                      Propostas do contato
                    </Link>
                  )}
                  <CreateLinkedTask
                    kind="contact"
                    id={contact.id}
                    title={"Retornar contato de " + contact.name}
                  />
                </div>
                <ContactMarketing key={contact.id} contactId={contact.id} email={profile.email} />
                <ProspectContactLinks contactId={contact.id} />
                {intelligence && <ProfileIntelligence key={contact.id} id={contact.id} />}

                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={paused}
                    onChange={(e) => setPaused(e.target.checked)}
                  />
                  Atendimento sem agente
                </label>
              </div>
            )
          )}
        </div>
        {error && (
          <div role="alert" className={s.error}>
            {error}
            {existing && onExisting && (
              <button
                type="button"
                className="ml-2 underline"
                onClick={() => onExisting(existing)}
              >
                Usar contato existente
              </button>
            )}
          </div>
        )}
        <footer className={s.footer}>
          {page === "received" ? <>
            <Button type="button" variant="ghost" onClick={onClose}>Fechar</Button>
            <Button type="button" onClick={() => setPage("identity")}>Editar contato</Button>
          </> : <>
          <Button
            type="button"
            variant="ghost"
            onClick={onClose}
            disabled={saving}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            onClick={() => void save()}
            disabled={
              saving ||
              loading ||
              lookup.loading ||
              !name.trim() ||
              (contact ? !revision : !phone.replace(/\D/g, ""))
            }
          >
            {saving
              ? "Salvando…"
              : lookup.loading
                ? "Consultando dados…"
                : contact ? "Salvar alterações" : initialStageId ? "Criar contato e negociação" : "Criar contato"}
          </Button>
          </>}
        </footer>
      </div>
    </dialog>
  );
}
