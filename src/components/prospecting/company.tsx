"use client";
import { RecordLabels } from "@/components/record-labels";

import {ContactLabels} from "@/components/contact-labels"
import { CommercialBatch } from "./commercial-batch";
import { CadencePanel } from "./cadence";
import { WhatsApp } from "@/components/channel-icons";
import { MaskedInput } from "@/components/ui/masked-input";
import { InternalComments } from "@/components/mentions/comments";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { initials as companyInitials, formatPhone } from "@/lib/utils";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  ReceiptText,
  Building2,
  BriefcaseBusiness,
  ChevronDown,
  FileText,
  Globe,
  ListChecks,
  MapPin,
  Network,
  ShieldCheck,
  UserRound,
  Headset,
  Mail,
  Megaphone,
  Phone,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TeamDirectory } from "@/lib/work-queue";
import {
  api,
  companyStatuses,
  Field,
  localDate,
  Notice,
  safeUrl,
  useData,
  when,
  type Company,
  type Permission,
  type Pipeline,
} from "./common";
import s from "./prospecting.module.css";
import { CampaignAssignment } from "./campaign-assignment";
import { CompanyCampaigns } from "./company-campaigns";
import { ResearchButton } from "./research-dialog";

function PublicLink({ url, label }: { url: string; label: string }) {
  const href = safeUrl(url);
  return href ? (
    <a className={s.link} href={href} target="_blank" rel="noopener noreferrer">
      {label || href}
    </a>
  ) : (
    <span>{label}</span>
  );
}
export function CompanyDetail({
  company,
  team,
  onClose,
  onRefresh,
  onQueue,
  campaigns,
  mailbox = false,
  onEnrich,
  billing,
  agenda,
  version,
  autoEnabled = false,
  initialAction,
}: {
  company: Company;
  team: TeamDirectory;
  onClose: () => void;
  onRefresh: () => void;
  onQueue: () => void;
  campaigns: boolean;
  mailbox?: boolean;
  onEnrich?: () => void;
  billing: boolean;
  agenda: boolean;
  version: number;
  autoEnabled?: boolean;
  initialAction?: "human" | "ai" | "funnel";
}) {
  const router = useRouter();
  const [active, setActive] = useState<"human" | "ai" | "funnel" | "campaign" | null>(
    initialAction ?? null,
  );
  const [commercialOpened, setCommercialOpened] = useState(false);
  const [campaignOpened, setCampaignOpened] = useState(false);
  const dataSection = useRef<HTMLDetailsElement>(null);
  const permissionSection = useRef<HTMLDetailsElement>(null);
  function openSection(section: HTMLDetailsElement | null, selector: string) {
    if (!section) return;
    section.open = true;
    section.querySelector<HTMLElement>(selector)?.focus();
    section.scrollIntoView({ block: "nearest" });
  }
  const [mode, setMode] = useState<"review" | "auto">("review");
  const [accepted, setAccepted] = useState(false);
  const handledAction = useRef<string | null>(null);
  const [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [funnel, setFunnel] = useState(""),
    [chosenContact, setChosenContact] = useState(company.contactId || "");
  const [people, setPeople] = useState(company.people || []),
    [profiles, setProfiles] = useState(company.profiles || []);
  const pipeline = useData<Pipeline>("/api/pipeline/stages?include=funnels");
  const matches = company.crm?.matches || [];
  const linked =
    matches.find((m) => m.id === chosenContact) ||
    (matches.length === 1 ? matches[0] : undefined);
  const existing = linked?.leadId ? linked : undefined;
  const savedContact = company.contactId
    ? matches.find((m) => m.id === company.contactId)
    : undefined;
  const conversationId = savedContact?.conversationId;
  const leadId = company.leadId || savedContact?.leadId;
  const funnelId =
    existing?.funnelId || funnel || pipeline.data?.funnels[0]?.id || "";
  const url = "/api/prospecting/companies/" + encodeURIComponent(company.id);
  const conversationLink = conversationId
    ? "/inbox?conversation=" + encodeURIComponent(conversationId)
    : null;
  const negotiationLink = company.leadId
    ? "/pipeline?oferta=" + encodeURIComponent(company.leadId)
    : null;
  const rawPhone = company.phone?.trim() || "";
  const digits = rawPhone.replace(/[^0-9]/g, "");
  const phoneLink =
    /^\+?[0-9 ().-]+$/.test(rawPhone) &&
    digits.length >= 8 &&
    digits.length <= 15
      ? "tel:" + (rawPhone.startsWith("+") ? "+" : "") + digits
      : null;
  const whatsapp = company.whatsapp?.trim();
  const website = company.website ? safeUrl(company.website) : null;
  const email = company.email?.trim() || "";
  const emailLink = /^[^\s@?#&]+@[^\s@?#&]+\.[^\s@?#&]+$/.test(email)
    ? "mailto:" + encodeURIComponent(email).replace("%40", "@")
    : null;
  useEffect(() => {
    if (!initialAction) {
      handledAction.current = null;
      return;
    }
    const key = company.id + initialAction;
    if (handledAction.current === key) return;
    handledAction.current = key;
    if (initialAction === "human") {
      if (conversationLink) router.replace(conversationLink);
      else setActive("human");
    } else if (initialAction === "funnel" && negotiationLink)
      router.replace(negotiationLink);
    else setActive(initialAction);
  }, [initialAction, company.id, conversationLink, negotiationLink, router]);
  async function run(key: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(key);
    setError("");
    setNotice("");
    try {
      await fn();
      setNotice(msg);
      onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  const fieldGroups = [
    {
      title: "Identificação",
      fields: [
        ["name", "Empresa"],
        ["unit", "Unidade"],
        ["category", "Segmento"],
        ["cnpj", "CNPJ"],
        ["size", "Porte"],
      ],
    },
    {
      title: "Canais de contato",
      fields: [
        ["phone", "Telefone"],
        ["email", "E-mail"],
        ["website", "Site"],
      ],
    },
    {
      title: "Localização",
      fields: [
        ["address", "Endereço"],
        ["city", "Cidade"],
        ["state", "Estado"],
      ],
    },
  ] as const;
  const initials = companyInitials(company.name);
  const location = [company.city, company.state].filter(Boolean).join(", ");
  const owner = team.members.find(
    (member) => member.id === company.ownerId,
  )?.name;
  return (
    <section className={s.companyProfile} aria-label="Ficha da empresa">
      {commercialOpened && <CommercialBatch
        ids={[company.id]}
        initialService={company.leadId ? "" : company.services[0] || ""}
        onClose={() => setCommercialOpened(false)}
        onDone={() => { setActive(null); onRefresh(); }}
      />}
      <header className={`${s.companyProfileHeader} wp-metric`}>
        <div className={s.companyProfileTop}>
          <span>
            <Building2 size={15} aria-hidden />
            Ficha da empresa
          </span>
          <div className={s.actions}>
            <CreateLinkedTask kind="prospect" id={company.id} title={"Acompanhar " + company.name} />
            {onEnrich && (
              <Button variant="outline" size="sm" onClick={onEnrich}>
                <Sparkles size={14} aria-hidden /> Enriquecer ficha
              </Button>
            )}
            <ResearchButton companyId={company.id} name={company.name} initialService={company.services[0]} />
            <Button variant="outline" size="sm" onClick={onClose}>
              <ArrowLeft size={14} aria-hidden />
              Voltar à lista
            </Button>
          </div>
        </div>
        <div className={s.companyProfileIdentity}>
          <div className={s.companyProfileMonogram} aria-hidden>
            {initials}
          </div>
          <div className={s.companyProfileName}>
            <h2>{company.name}</h2>{company.contactId&&<ContactLabels key={company.contactId} id={company.contactId}/>}
            <RecordLabels kind="prospect" key={"prospect-"+company.id} id={company.id} />
            <div className={s.companyProfileMeta}>
              {company.category && <span>{company.category}</span>}
              {whatsapp && whatsapp.replace(/\D/g, "") !== digits && (
                <span><WhatsApp size={14} aria-hidden /> WhatsApp · {whatsapp}</span>
              )}
              {company.unit && (
                <span>
                  <Building2 size={14} aria-hidden />
                  {company.unit}
                </span>
              )}
              {location && (
                <span>
                  <MapPin size={14} aria-hidden />
                  {location}
                </span>
              )}
            </div>
          </div>
          <span className={s.companyProfileStatus} data-status={company.status}>
            <span aria-hidden />
            {companyStatuses[company.status]}
          </span>
        </div>
        {(phoneLink || emailLink || website) && (
          <div className={s.companyContactCards} aria-label="Canais de contato">
            {phoneLink && (
              <a href={phoneLink} className={s.companyContactCard}>
                <Phone aria-hidden size={16} />
                <span><small>Telefone</small><strong>{/^55\d{10,11}$/.test(digits) ? formatPhone(rawPhone) : rawPhone}</strong></span>
              </a>
            )}
            {emailLink && (
              <a href={mailbox ? "/emails?" + new URLSearchParams({to:email,prospect:company.id}) : emailLink} className={s.companyContactCard}>
                <Mail aria-hidden size={16} />
                <span><small>E-mail</small><strong>{email}</strong></span>
              </a>
            )}
            {website && (
              <a href={website} className={s.companyContactCard} target="_blank" rel="noopener noreferrer">
                <Globe aria-hidden size={16} />
                <span><small>Site</small><strong>{new URL(website).host}</strong></span>
              </a>
            )}
          </div>
        )}
      </header>
      <div
        className={s.companyActions}
        role="group"
        aria-label="Ações da empresa"
      >
        {conversationLink ? (
          <Link className={`${s.companyAction} wp-metric`} href={conversationLink}>
            <Headset aria-hidden size={19} />
            Contato humano
          </Link>
        ) : (
          <button
            className={`${s.companyAction} wp-metric`}
            aria-expanded={active === "human"}
            aria-controls="prospect-human"
            onClick={() => {
              setActive(active === "human" ? null : "human");
              setAccepted(false);
            }}
          >
            <Headset aria-hidden size={19} />
            Contato humano
          </button>
        )}
        <button
          data-action="ai" className={`${s.companyAction} wp-metric`}
          aria-expanded={active === "ai"}
          aria-controls="prospect-ai"
          onClick={() => {
            setActive(active === "ai" ? null : "ai");
            setAccepted(false);
          }}
        >
          <Sparkles aria-hidden size={19} />
          Abordagem com IA
        </button>
        {campaigns && (
          <button
            type="button"
            data-action="campaign" className={`${s.companyAction} wp-metric`}
            aria-expanded={active === "campaign"}
            aria-controls="prospect-campaign"
            onClick={() => {
              setActive(active === "campaign" ? null : "campaign");
              setCampaignOpened(true);
              setAccepted(false);
            }}
          >
            <Megaphone aria-hidden size={19} />
            Adicionar à campanha
          </button>
        )}
        {negotiationLink ? (
          <Link data-action="lead" className={`${s.companyAction} wp-metric`} href={negotiationLink}>
            <BriefcaseBusiness aria-hidden size={19} />
            Abrir negociação
          </Link>
        ) : (
          <button
            data-action="lead" className={`${s.companyAction} wp-metric`}
            aria-expanded={active === "funnel"}
            aria-controls="prospect-funnel"
            onClick={() => {
              setActive(active === "funnel" ? null : "funnel");
              setAccepted(false);
            }}
          >
            <BriefcaseBusiness aria-hidden size={19} />
            Adicionar ao funil de vendas
          </button>
        )}
        {company.status !== "discarded" && (
          <button type="button" data-action="lead" className={`${s.companyAction} wp-metric`}
            onClick={() => setCommercialOpened(true)}>
            <BriefcaseBusiness aria-hidden size={19} />
            {company.leadId ? "Novo serviço" : "Negociação por serviço"}
          </button>
        )}
        {company.contactId && company.leadId && (
          <Link className={`${s.companyAction} wp-metric`} href={"/contatos/servicos?contato=" + encodeURIComponent(company.contactId)}>
            <ListChecks aria-hidden size={19} /> Serviços e negócios
          </Link>
        )}
        {agenda && conversationLink && (
          <Link className={`${s.companyAction} wp-metric`} href={conversationLink + "&acao=agendar"}>
            <CalendarDays size={19} aria-hidden /> Agendar
          </Link>
        )}
        {billing && leadId && (
          <Link
            className={`${s.companyAction} wp-metric`}
            href={"/pipeline/" + encodeURIComponent(leadId) + "/cobrancas"}
          >
            <ReceiptText size={19} aria-hidden /> Ver cobranças
          </Link>
        )}
      </div>
      <Notice message={error} error />
      <Notice message={notice} />
      {campaigns && (
        <div id="prospect-campaign" hidden={active !== "campaign"}>
          {campaignOpened && (
            <CampaignAssignment companies={[{ id: company.id, name: company.name }]} onSaved={onRefresh} />
          )}
        </div>
      )}
      {!conversationLink && (
        <div id="prospect-human" hidden={active !== "human"}>
          <section className={s.actionPanel}>
            <h3>Contato humano</h3>
            <div className={s.companyLinks}>
              {(whatsapp ||
                phoneLink ||
                savedContact?.channel === "whatsapp") && (
                <Button size="sm" onClick={onQueue}>
                  Mensagem individual no WhatsApp
                </Button>
              )}
              {phoneLink && (
                <a className={s.link} href={phoneLink}>
                  <Phone size={15} aria-hidden />
                  Ligar para {/^55\d{10,11}$/.test(digits) ? formatPhone(rawPhone) : rawPhone}
                </a>
              )}
              {emailLink && (
                <a className={s.link} href={mailbox ? "/emails?" + new URLSearchParams({to:email,prospect:company.id}) : emailLink}>
                  <Mail size={15} aria-hidden />
                  Enviar e-mail para {email}
                </a>
              )}
              {mailbox && email && (
                <Link className={s.link} href={"/emails?" + new URLSearchParams({prospect:company.id})}>
                  <Mail size={15} aria-hidden /> Histórico de e-mails
                </Link>
              )}
            </div>
            {!whatsapp &&
              !phoneLink &&
              !emailLink &&
              savedContact?.channel !== "whatsapp" && (
                <div>
                  <p className={s.meta}>
                    Cadastre um telefone ou e-mail para entrar em contato.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      openSection(dataSection.current, 'input[name="phone"]')
                    }
                  >
                    Completar dados de contato
                  </Button>
                </div>
              )}
          </section>
        </div>
      )}
      <div id="prospect-ai" hidden={active !== "ai"}>
        <form
          className={s.actionPanel}
          onSubmit={(e) => {
            e.preventDefault();
            if (mode === "auto" && (!autoEnabled || !accepted)) return;
            const f = new FormData(e.currentTarget);
            void run(
              "generate",
              async () => {
                await api("/api/prospecting/outreach", {
                  action: mode === "auto" ? "automate" : "generate",
                  companyId: company.id,
                  service: String(f.get("service")).trim(),
                  ...(mode === "auto" ? { confirmed: true } : {}),
                });
                setAccepted(false);
                onQueue();
              },
              "Abordagem solicitada.",
            );
          }}
        >
          <h3>Abordagem com IA</h3>
          <div className={s.grid}>
            <Field label="Serviço para a abordagem">
              <input
                name="service"
                defaultValue={company.services[0] || ""}
                onChange={() => setAccepted(false)}
                required
                maxLength={150}
              />
            </Field>
            <Field label="Modo de abordagem">
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as typeof mode);
                  setAccepted(false);
                }}
              >
                <option value="review">Rascunho para revisão</option>
                <option value="auto" disabled={!autoEnabled}>
                  Envio automático
                </option>
              </select>
            </Field>
          </div>
          {!autoEnabled && (
            <p className={s.meta}>
              O envio automático está desativado nas configurações de
              prospecção.
            </p>
          )}
          {mode === "auto" && !company.whatsappPermission?.allowed && (
            <p className={s.meta}>
              O envio depende da autorização do cliente para WhatsApp.{" "}
              <button
                type="button"
                className={s.link}
                onClick={() =>
                  openSection(permissionSection.current, "summary")
                }
              >
                Conferir permissões
              </button>
            </p>
          )}
          {mode === "auto" && (
            <label className="flex items-start gap-2 text-sm">
              <input
                className="mt-1"
                required
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />
              Autorizo o envio automático da abordagem gerada para{" "}
              {company.name} pela conexão configurada.
            </label>
          )}
          <div>
            <Button
              size="sm"
              disabled={
                !!busy || (mode === "auto" && (!autoEnabled || !accepted))
              }
            >
              {mode === "auto"
                ? "Autorizar abordagem automática"
                : "Qualificar e gerar rascunho"}
            </Button>
          </div>
        </form>
      </div>
      {!company.leadId && (
        <div id="prospect-funnel" hidden={active !== "funnel"}>
          <form
            className={s.actionPanel}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const due = String(f.get("due") || "");
              void run(
                "convert",
                () =>
                  api(url + "/convert", {
                    stageId: f.get("stage"),
                    funnelId,
                    contactId: chosenContact || undefined,
                    ownerId: f.get("owner") || undefined,
                    nextAction: f.get("action") || undefined,
                    nextDue: due ? new Date(due).toISOString() : undefined,
                  }),
                "Empresa convertida em negociação.",
              );
            }}
          >
            <h3>Converter em negociação</h3>
            {!whatsapp &&
              !phoneLink &&
              !emailLink &&
              !company.contactId &&
              !matches.length && (
                <p className={s.meta}>
                  Para converter esta empresa, informe um telefone ou e-mail.{" "}
                  <button
                    type="button"
                    className={s.link}
                    onClick={() =>
                      openSection(dataSection.current, 'input[name="phone"]')
                    }
                  >
                    Completar dados
                  </button>
                </p>
              )}
            {existing?.leadId && (
              <p className={s.meta}>
                O contato já possui uma negociação. Para manter o cartão atual e vender outro serviço, use{" "}
                <button type="button" className={s.link} onClick={() => setCommercialOpened(true)}>
                  Negociação por serviço
                </button>.
              </p>
            )}
            <Notice message={pipeline.error} error />
            <div className={s.grid}>
              <Field label="Funil">
                <select
                  required
                  disabled={!!existing?.funnelId}
                  value={funnelId}
                  onChange={(e) => setFunnel(e.target.value)}
                >
                  {pipeline.data?.funnels.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Etapa de entrada">
                <select
                  required
                  key={funnelId + (existing?.stageId || "")}
                  name="stage"
                  defaultValue={existing?.stageId || undefined}
                >
                  {pipeline.data?.stages
                    .filter(
                      (x) =>
                        x.funnelId === funnelId &&
                        x.kind === "open" &&
                        (!existing?.stageId || x.id === existing.stageId),
                    )
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                </select>
              </Field>
            </div>
            {matches.length > 0 && (
              <Field label="Contato correspondente">
                <select
                  value={chosenContact}
                  required={matches.length > 1}
                  onChange={(e) => setChosenContact(e.target.value)}
                >
                  <option value="">Selecione o contato</option>
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.phone || m.channel}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <div className={s.grid}>
              <Field label="Responsável pela negociação">
                <select
                  name="owner"
                  defaultValue={company.ownerId || team.current}
                >
                  <option value="">Sem responsável</option>
                  {team.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Próxima ação da negociação">
                <input name="action" defaultValue={company.nextAction || ""} />
              </Field>
              <Field label="Prazo da ação">
                <input
                  name="due"
                  type="datetime-local"
                  defaultValue={localDate(company.nextDue)}
                />
              </Field>
            </div>
            <div>
              <Button disabled={!!busy || !funnelId}>
                Converter em negociação
              </Button>
            </div>
          </form>
        </div>
      )}
      <div className={s.companyLayout}>
        <details className={s.companySection} ref={dataSection} open>
          <summary className={s.companyProfileSummary}>
            <span>
              <Building2 size={17} aria-hidden />
              Dados da empresa
            </span>
            <ChevronDown size={16} aria-hidden />
          </summary>
          <form
            className={s.stack}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const due = String(f.get("nextDue") || "");
              const fields = Object.fromEntries(
                fieldGroups.flatMap((group) =>
                  group.fields.map(([key]) => [
                    key,
                    String(f.get(key) || "").trim() || null,
                  ]),
                ),
              );
              void run(
                "save",
                () =>
                  api(
                    url,
                    {
                      ...fields,
                      people: people.map((p) =>
                        Object.fromEntries(
                          Object.entries(p).filter(
                            ([, v]) => typeof v === "string" && v.trim(),
                          ),
                        ),
                      ),
                      profiles,
                      notes: String(f.get("notes") || ""),
                      status: f.get("status"),
                      ownerId: f.get("ownerId") || null,
                      nextAction: f.get("nextAction") || null,
                      nextDue: due ? new Date(due).toISOString() : null,
                    },
                    "PATCH",
                  ),
                "Ficha atualizada.",
              );
            }}
          >
            {fieldGroups.map((group) => (
              <fieldset key={group.title} className={s.companyProfileFields} data-fields={group.fields[0][0]}>
                <legend>{group.title}</legend>
                <div className={s.grid}>
                  {group.fields.map(([key, label]) => (
                    <Field key={key} label={label}>
                      <MaskedInput mask={key === "phone" || key === "cnpj" ? key : undefined}
                        name={key}
                        type={
                          key === "phone" ? "tel" : key === "email"
                            ? "email"
                            : key === "website"
                              ? "url"
                              : "text"
                        }
                        defaultValue={company[key] || ""}
                        required={key === "name"}
                      />
                    </Field>
                  ))}
                </div>
              </fieldset>
            ))}
            <details className={s.companySection}>
              <summary className={s.companyProfileSummary}>
                <span><UserRound size={17} aria-hidden /> Pessoas e perfis públicos</span>
                <ChevronDown size={16} aria-hidden />
              </summary>
              <div className={s.stack}>
                {people.map((p, i) => (
                  <div key={i} className={s.record}>
                    <div className={s.grid}>
                      {(
                        [
                          ["name", "Nome"],
                          ["role", "Cargo"],
                          ["email", "E-mail"],
                          ["phone", "Telefone"],
                          ["url", "URL do perfil"],
                        ] as const
                      ).map(([k, l]) => (
                        <Field key={k} label={l}>
                          <MaskedInput mask={k === "phone" ? "phone" : undefined}
                            value={p[k] || ""}
                            required={k === "name"}
                            onChange={(e) =>
                              setPeople((rows) =>
                                rows.map((x, j) =>
                                  j === i ? { ...x, [k]: k === "phone" ? e.target.value.replace(/[() -]/g, "") : e.target.value } : x,
                                ),
                              )
                            }
                          />
                        </Field>
                      ))}
                    </div>
                    <div>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setPeople((rows) => rows.filter((_, j) => j !== i))
                        }
                      >
                        Remover pessoa
                      </Button>
                    </div>
                  </div>
                ))}
                <div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPeople((rows) => [...rows, { name: "", role: "" }])
                    }
                  >
                    Adicionar pessoa
                  </Button>
                </div>
                {profiles.map((p, i) => (
                  <div className={s.grid} key={i}>
                    <Field label="Rede">
                      <input
                        required
                        value={p.platform}
                        onChange={(e) =>
                          setProfiles((rows) =>
                            rows.map((x, j) =>
                              j === i ? { ...x, platform: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </Field>
                    <Field label="URL do perfil">
                      <input
                        required
                        type="url"
                        value={p.url}
                        onChange={(e) =>
                          setProfiles((rows) =>
                            rows.map((x, j) =>
                              j === i ? { ...x, url: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </Field>
                    <div className="self-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setProfiles((rows) => rows.filter((_, j) => j !== i))
                        }
                      >
                        Remover perfil
                      </Button>
                    </div>
                  </div>
                ))}
                <div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setProfiles((rows) => [...rows, { platform: "", url: "" }])
                    }
                  >
                    Adicionar perfil
                  </Button>
                </div>
              </div>
            </details>
            <fieldset className={s.companyProfileFields}>
              <legend>Acompanhamento comercial</legend>
              <div className={s.stack}>
                <div className={s.grid}>
                  <Field label="Qualificação">
                    <select defaultValue={company.status} name="status">
                      {Object.entries(companyStatuses).map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Responsável">
                    <select name="ownerId" defaultValue={company.ownerId || ""}>
                      <option value="">Sem responsável</option>
                      {team.members.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className={s.grid}>
                  <Field label="Próxima ação">
                    <input
                      name="nextAction"
                      defaultValue={company.nextAction || ""}
                    />
                  </Field>
                  <Field label="Prazo">
                    <input
                      type="datetime-local"
                      name="nextDue"
                      defaultValue={localDate(company.nextDue)}
                    />
                  </Field>
                </div>
                <Field label="Anotações">
                  <textarea name="notes" defaultValue={company.notes || ""} />
                </Field>
              </div>
            </fieldset>
            <div className={s.companySave}>
              <Button disabled={!!busy}>
                {busy === "save" ? "Salvando…" : "Salvar ficha"}
              </Button>
            </div>
          </form>
        </details>
        <aside className={s.companyContext} aria-label="Contexto da empresa">
          <section className={s.companyFollowUp}>
            <header>
              <ListChecks size={19} aria-hidden />
              <h3>Acompanhamento comercial</h3>
            </header>
            <dl>
              <div><dt>Próxima ação</dt><dd>{company.nextAction || "Sem próxima ação"}</dd></div>
              {company.nextDue && (
                <div><dt>Prazo</dt><dd>{when(company.nextDue)}</dd></div>
              )}
              <div><dt>Responsável</dt><dd>{owner || "Sem responsável"}</dd></div>
            </dl>
            <Button type="button" variant="outline" size="sm" onClick={() =>
              openSection(dataSection.current, 'input[name="nextAction"]')
            }>
              Editar acompanhamento
            </Button>
          </section>
          <CadencePanel key={company.id} company={company} team={team} version={version} />
          <details className={s.companySection}>
            <summary className={s.companyProfileSummary}>
              <span>
                <FileText size={17} aria-hidden />
                Fontes da pesquisa
              </span>
              <ChevronDown size={16} aria-hidden />
            </summary>
            <div className={s.stack}>
              {!!company.discoveries?.length && (
                <details>
                  <summary className="cursor-pointer text-sm text-brand-ink">
                    Histórico de descoberta
                  </summary>
                  {company.discoveries.map((d) => (
                    <div className={s.record} key={d.searchId}>
                      <strong>
                        {[d.query, d.location].filter(Boolean).join(" · ") ||
                          d.service}
                      </strong>
                      <p className={s.meta}>
                        {d.service} · {when(d.foundAt)}
                      </p>
                      {d.removedAt && (
                        <p className={s.meta}>
                          Retirada desta busca em {when(d.removedAt)}
                        </p>
                      )}
                      {d.observations?.map((o, i) => (
                        <p className="text-sm" key={i}>
                          <PublicLink
                            url={o.evidence?.[0]?.url || o.website || o.source}
                            label={o.evidence?.[0]?.label || o.website || o.source}
                          />
                          {o.phone ? " · " + o.phone : ""}
                          {o.email ? " · " + o.email : ""}
                        </p>
                      ))}
                    </div>
                  ))}
                </details>
              )}
              {(company.evidence || []).length ? (
                company.evidence.map((e, i) => (
                  <PublicLink key={i} url={e.url} label={e.label} />
                ))
              ) : (
                <p className={s.meta}>Nenhuma fonte registrada.</p>
              )}
            </div>
          </details>
          <details className={s.companySection}>
            <summary className={s.companyProfileSummary}>
              <span>
                <Network size={17} aria-hidden />
                Vínculos no CRM
              </span>
              <ChevronDown size={16} aria-hidden />
            </summary>
            <div className={s.stack}>
              {!!company.units?.length && (
                <div>
                  <h4 className="text-sm font-semibold">Outras unidades</h4>
                  {company.units.map((u) => (
                    <div key={u.id}>
                      <Link
                        className={s.link}
                        href={"/prospeccao?empresa=" + encodeURIComponent(u.id)}
                      >
                        {[u.name, u.unit, u.address, u.city, u.state]
                          .filter(Boolean)
                          .join(" · ")}
                      </Link>
                    </div>
                  ))}
                </div>
              )}
              {company.crm?.clientFenceId && (
                <p className={s.meta}>
                  Área de clientes · {company.crm.clientFenceId}
                </p>
              )}
              {company.crm?.lastInteraction && (
                <p className={s.meta}>
                  Última interação em {when(company.crm.lastInteraction)}
                </p>
              )}
              {!company.leadId && matches.length > 0 && (
                <form
                  className={s.actions}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(
                      "link",
                      () => api(url, { contactId: chosenContact || null }, "PATCH"),
                      "Vínculo atualizado.",
                    );
                  }}
                >
                  <Field label="Contato vinculado">
                    <select
                      value={chosenContact}
                      onChange={(e) => setChosenContact(e.target.value)}
                    >
                      <option value="">Sem vínculo</option>
                      {matches.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} · {m.phone || m.channel}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy || chosenContact === (company.contactId || "")}
                  >
                    Salvar vínculo
                  </Button>
                </form>
              )}
              {matches.length ? (
                matches.map((m) => (
                  <p key={m.id} className="text-sm">
                    {m.name} · {m.channel}
                    {m.phone ? " · " + m.phone : ""}
                  </p>
                ))
              ) : (
                <p className={s.meta}>Nenhum contato correspondente localizado.</p>
              )}
            </div>
          </details>
          <details
            id="prospect-permissions"
            ref={permissionSection}
            className={s.companySection}
          >
            <summary className={s.companyProfileSummary}>
              <span>
                <ShieldCheck size={17} aria-hidden />
                Permissões de contato
              </span>
              <ChevronDown size={16} aria-hidden />
            </summary>
            <div className={s.stack}>
              {company.whatsappPermission && (
                <p className={s.meta}>
                  Marketing no WhatsApp:{" "}
                  {company.whatsappPermission.allowed ? "autorizado" : "revogado"} ·{" "}
                  {company.whatsappPermission.source} ·{" "}
                  {when(company.whatsappPermission.date)}
                </p>
              )}
              {(company.permissions || []).map((p, i) => (
                <div className={s.row} key={i}>
                  <p className="text-sm">
                    {p.channel} · {p.destination} ·{" "}
                    {p.allowed ? "Permitido" : "Revogado"}
                    <small className="block">
                      {p.source} · {when(p.date)}
                    </small>
                  </p>
                  {p.allowed && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!!busy}
                      onClick={() =>
                        void run(
                          "permission",
                          () =>
                            api(
                              url,
                              {
                                permissions: company.permissions.map((x, j) =>
                                  j === i
                                    ? {
                                        ...x,
                                        allowed: false,
                                        date: new Date().toISOString(),
                                      }
                                    : x,
                                ),
                              },
                              "PATCH",
                            ),
                          "Permissão revogada.",
                        )
                      }
                    >
                      Revogar
                    </Button>
                  )}
                </div>
              ))}
              <details>
                <summary className="cursor-pointer text-sm text-brand-ink">
                  Registrar permissão explícita
                </summary>
                <form
                  className={s.stack}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const permission: Permission = {
                      channel: String(f.get("channel")) as Permission["channel"],
                      destination: String(f.get("destination")).trim(),
                      source: String(f.get("source")).trim(),
                      date: new Date().toISOString(),
                      allowed: true,
                    };
                    void run(
                      "permission",
                      () =>
                        api(
                          url,
                          {
                            permissions: [
                              ...(company.permissions || []).filter(
                                (p) =>
                                  p.channel !== permission.channel ||
                                  p.destination !== permission.destination,
                              ),
                              permission,
                            ],
                          },
                          "PATCH",
                        ),
                      "Permissão registrada.",
                    );
                  }}
                >
                  <div className={s.grid}>
                    <Field label="Canal">
                      <select name="channel">
                        <option value="whatsapp">WhatsApp</option>
                        <option value="email">E-mail</option>
                        <option value="instagram">Instagram</option>
                      </select>
                    </Field>
                    <Field label="Destino autorizado">
                      <input
                        required
                        name="destination"
                        placeholder="Telefone, e-mail ou perfil"
                      />
                    </Field>
                  </div>
                  <Field label="Origem da autorização">
                    <input
                      required
                      name="source"
                      placeholder="Onde o cliente autorizou o contato"
                    />
                  </Field>
                  <label className="text-sm">
                    <input required type="checkbox" /> O cliente autorizou o contato
                    neste canal e destino.
                  </label>
                  <div>
                    <Button size="sm" disabled={!!busy}>
                      Registrar permissão
                    </Button>
                  </div>
                </form>
              </details>
            </div>
          </details>
          {campaigns && (
            <CompanyCampaigns companyId={company.id} version={version} />
          )}
          <InternalComments key={company.id} kind="prospect" record={company.id} />
        </aside>
      </div>
    </section>
  );
}
