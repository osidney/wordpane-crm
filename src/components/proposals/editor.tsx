"use client";
import type { proposalTemplate } from "./directory";
import { useDraftGuard } from "@/components/ui/use-draft-guard";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  CalendarClock,
  ArrowLeft,
  Clock,
  ContactRound,
  Fingerprint,
  Globe2,
  Mail,
  MapPin,
  Pencil,
  Phone,
  RefreshCw,
  Repeat2,
  FileText,
  Package,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import { NewDealButton } from "@/components/pipeline/new-deal";
import { DealField } from './proposal-deal';
import { ContactPicker } from "./contact-picker";
import { ProfileDialog } from "@/components/contacts/profile-dialog";
import { RegistrationLink } from "@/components/contacts/registration-link";
import { NewContactDialog } from "@/components/contacts/new-contact-dialog";
import { useData } from "@/components/prospecting/common";
import {
  brl,
  fields,
  paymentMethods,
  total,
  type ProposalInput,
  type ProposalDeal,
  type ProposalLink,
  type Field,
  type Item,
  type Product,
  type Document,
} from "@/lib/proposals";
import { formatPhone } from "@/lib/utils";
import type { ContactProfile } from "@/lib/contact-profile";
import { PageHead, write } from "./shared";
import s from "./proposals.module.css";
type Selected = {
  contact: { id: string; name: string; phone: string | null };
  profile: ContactProfile;
};
const customerFields = [
  { field: "cpfCnpj", icon: Fingerprint },
  { field: "phone", icon: Phone },
  { field: "email", icon: Mail },
  { field: "website", icon: Globe2 },
  { field: "address", icon: MapPin },
] as const;
const emptyItem = (): Item => ({
  productId: null,
  name: "",
  description: "",
  unitCents: 0,
  quantity: 1,
});
function futureDate(today: string, days: number) {
  const date = new Date(today + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function ProposalDraft(){
  const [draft,setDraft]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("")
  return <details><summary className="cursor-pointer text-sm font-semibold text-brand-text">Sugerir escopo com IA</summary>
    <p className="my-2 text-xs">Apenas o título e a descrição serão enviados ao modelo de propostas. Revise antes de substituir o texto.</p>
    <button type="button" disabled={busy} className="flex items-center gap-2 text-sm" onClick={async e=>{
      const form=e.currentTarget.form
      if(!form)return
      const values=new FormData(form)
      setError("");setDraft("");setBusy(true)
      try{
        const response=await fetch("/api/proposals/draft-ai",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({title:values.get("title"),description:values.get("description")||""})})
        const result=await response.json()
        if(!response.ok)setError(result.error?.message||"Não foi possível gerar o escopo.")
        else setDraft(result.description)
      }catch{setError("Não foi possível gerar o escopo.")}finally{setBusy(false)}
    }}><Sparkles size={16}/>{busy?"Gerando…":"Gerar sugestão"}</button>
    {error&&<p role="alert">{error}</p>}
    {draft&&<><p className="my-3 whitespace-pre-wrap text-sm">{draft}</p><button type="button" onClick={e=>{
      const field=e.currentTarget.form?.elements.namedItem("description")
      if(field instanceof HTMLTextAreaElement){field.value=draft;field.dispatchEvent(new Event("input",{bubbles:true}));setDraft("")}
    }}>Usar sugestão na descrição</button></>}
  </details>
}
export function ProposalEditor({
  contactId,
  leadId,
  canSelectDeal,
  canCreateDeal,
  initial,
  template,
  starterItem,
  agroQuote,
  products,
  today,
}: {
  contactId?: string;
  leadId?: string;
  canSelectDeal?: boolean;
  canCreateDeal?: boolean;
  initial?: Document & ProposalLink & { contactId: string; visibleFields: Field[] };
  template?: ReturnType<typeof proposalTemplate>;
  starterItem?: Item;
  agroQuote?: { id: string; title: string; description: string };
  products: Product[];
  today: string;
}) {
  const router = useRouter();
  const content = initial ?? template;
  const [customer, setCustomer] = useState(
      initial?.contactId || contactId || "",
    ),
    [choice, setChoice] = useState(initial?.leadId || leadId || ""),
    [newContact, setNewContact] = useState(false);
  const [items, setItems] = useState<Item[]>(content?.items || [starterItem ?? emptyItem()]),
    [visible, setVisible] = useState<Field[]>(
      initial?.visibleFields || ["email", "phone"],
    );
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [editCustomer, setEditCustomer] = useState(false),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    const refresh = () => setRevision((n) => n + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const selected = useData<Selected>(
    customer
      ? "/api/contacts/" + encodeURIComponent(customer) + "/profile"
      : null,
    revision,
  );
  const deals = useData<{ deals: ProposalDeal[] }>(
    customer && canSelectDeal ? "/api/proposals?choices=1&contactId=" + encodeURIComponent(customer) + "&revision=" + revision : null,
  );
  const options = deals.data?.deals ?? [];
  const chosen = choice ? options.find((d) => d.id === choice) : options.length === 1 ? options[0] : undefined;
  const needsChoice = canSelectDeal && !!customer && (
    !deals.data || !!deals.error || (!chosen && (!!choice || options.length > 1))
  );
  const formRef = useRef<HTMLFormElement>(null);
  const initialFields = useRef("");
  const [draftFields, setFields] = useState("");
  const readFields = (form: HTMLFormElement) => JSON.stringify(Array.from(new FormData(form).entries()));
  useEffect(() => {
    if (formRef.current) initialFields.current = readFields(formRef.current);
  }, []);
  const guard = useDraftGuard(JSON.stringify([customer, choice, items, visible, draftFields]));
  const choose = (id: string) => {
    setCustomer(id);
    setChoice("");
    setError("");
    setNewContact(false);
  };
  const changeItem = (i: number, patch: Partial<Item>) =>
    setItems((old) =>
      old.map((row, index) => (index === i ? { ...row, ...patch } : row)),
    );
  async function save(form: HTMLFormElement) {
    if (busy) return;
    if (!customer) {
      setError("Escolha um contato para a proposta.");
      return;
    }
    if (needsChoice) {
      setError(deals.error || (!deals.data ? "Aguarde o carregamento das negociações." : "Escolha a negociação desta proposta."));
      return;
    }
    setBusy(true);
    setError("");
    const data = new FormData(form),
      string = (k: string) => String(data.get(k) || "");
    const value: ProposalInput = {
      contactId: customer,
      leadId: chosen?.id,
      agroPropertyId: agroQuote && customer === contactId ? agroQuote.id : undefined,
      title: string("title"),
      description: string("description"),
      deliveryTerms: string("deliveryTerms"),
      terms: string("terms"),
      validUntil: string("validUntil"),
      dueDate: string("dueDate"),
      billingType: string("billingType") as ProposalInput["billingType"],
      items,
      visibleFields: visible,
    };
    try {
      const saved = await write<{ proposal: { id: string } }>(
        "/api/proposals" + (initial ? "/" + initial.id : ""),
        initial ? "PATCH" : "POST",
        value,
      );
      guard.saved();
      router.push("/propostas?id=" + saved.proposal.id);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  const snapshot = selected.data,
    detail = snapshot?.profile;
  const values: Record<Field, string> = {
    email: detail?.email || "",
    phone: snapshot?.contact.phone ? formatPhone(snapshot.contact.phone) : "",
    cpfCnpj: detail?.cpfCnpj || "",
    website: detail?.website || "",
    address: detail
      ? [
          detail.address,
          detail.addressNumber,
          detail.complement,
          detail.province,
          detail.city,
          detail.state,
          detail.postalCode,
          detail.country,
        ]
          .filter(Boolean)
          .join(", ")
      : "",
  };
  const namedItems = items.filter((item) => item.name.trim() || item.unitCents>0);
  return (
    <main className={s.workspace}>
      <Link
        className={s.back}
        onNavigate={async e => {
          if (!busy && !guard.dirty) return;
          e.preventDefault();
          if (!busy && await guard.mayLeave()) router.push(initial ? "/propostas?id=" + initial.id : "/propostas");
        }}
        href={initial ? "/propostas?id=" + initial.id : "/propostas"}
      >
        <ArrowLeft size={15} /> Propostas
      </Link>
      <PageHead
        title={initial ? "Editar proposta" : "Nova proposta"}
        subtitle={template ? "Escolha o cliente e confira os itens e as novas datas da proposta antes de salvar." : "Prepare o escopo, os valores e as condições para o cliente."}
      />
      <form
        className={s.editor}
        ref={formRef}
        onChange={event => {
          const next = readFields(event.currentTarget);
          setFields(next === initialFields.current ? "" : next);
        }}
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <div className={s.stack}>
          <section className={`${s.panel} ${s.customerPanel}`} aria-labelledby="proposal-client">
            <h2 id="proposal-client">
              <ContactRound size={18} /> Cliente
            </h2>
            {!customer ? (
              <ContactPicker onSelect={choose} onCreate={() => setNewContact(true)} />
            ) : (
              <>
                <div className={s.customerCard}>
                  <div className={s.customerIdentity}>
                    <strong>
                      {snapshot?.contact.name || (selected.error ? "Contato selecionado" : "Carregando contato…")}
                    </strong>
                  </div>
                  <div className={s.customerActions}>
                    <button
                      type="button"
                      className={s.secondary}
                      disabled={!snapshot}
                      onClick={() => setEditCustomer(true)}
                    >
                      <Pencil size={14} aria-hidden /> Editar cadastro
                    </button>
                    <button
                      className={s.secondary}
                      type="button"
                      onClick={() => setRevision((v) => v + 1)}
                    >
                      <RefreshCw size={14} aria-hidden /> Atualizar dados
                    </button>
                    <button
                      type="button"
                      className={s.secondary}
                      onClick={() => choose("")}
                    >
                      <Repeat2 size={15} aria-hidden /> Trocar contato
                    </button>
                    {canCreateDeal && snapshot && <NewDealButton
                      contactId={customer} contactName={snapshot.contact.name || "Contato"}
                      phone={snapshot.contact.phone} className={s.secondary}
                      onCreated={(id) => {
                        setChoice(id);
                        setError("");
                        setRevision((n) => n + 1);
                      }}
                    />}
                    <RegistrationLink
                      key={customer}
                      id={customer}
                      phone={snapshot?.contact.phone}
                      actionClassName={`${s.secondary} ${s.customerRequest}`}
                    />
                  </div>
                </div>
                {canSelectDeal && <DealField
                  contactId={customer} chosen={chosen} missing={!!choice && !chosen}
                  deals={deals.data?.deals} error={deals.error}
                  onChange={(id) => { setChoice(id); setError(""); }}
                />}
                {selected.error && <p role="alert">{selected.error}</p>}
                <fieldset className={s.customerVisibility}>
                  <legend>Dados exibidos na proposta e no PDF</legend>
                  <div className={s.checks}>
                    {customerFields.map(({ field, icon: Icon }) => (
                      <label key={field} className={field === "address" ? s.customerAddress : undefined}>
                        <Icon size={16} aria-hidden />
                        <span>
                          <b>{fields[field]}</b>
                          <small>{values[field] || (snapshot ? "Sem cadastro" : "—")}</small>
                        </span>
                        <input
                          type="checkbox"
                          aria-label={fields[field]}
                          checked={visible.includes(field)}
                          onChange={(e) =>
                            setVisible((old) =>
                              e.target.checked
                                ? [...old, field]
                                : old.filter((f) => f !== field),
                            )
                          }
                        />
                      </label>
                    ))}
                  </div>
                </fieldset>
              </>
            )}
          </section>
          <section className={s.panel}>
            <h2>
              <FileText size={18} /> Escopo da proposta
            </h2>
            <label>
              Título
              <input
                name="title"
                required
                maxLength={180}
                defaultValue={content?.title ?? agroQuote?.title}
                placeholder="Ex.: Implantação do CRM"
              />
            </label>
            <label>
              Descrição
              <textarea
                name="description"
                rows={3}
                maxLength={8000}
                defaultValue={content?.description ?? agroQuote?.description}
              />
            </label>
            <ProposalDraft/>
          </section>
          <section className={s.panel}>
            <h2>
              <Package size={18} /> Produtos e serviços
            </h2>
            {items.map((row, i) => (
              <div className={s.itemEditor} key={i}>
                <div className={s.panelHead}>
                  <div>
                    <b>{row.name.trim() || "Item " + (i + 1)}</b>
                    {row.name.trim() && <small>{brl(row.quantity * row.unitCents)}</small>}
                  </div>
                  <button
                    type="button"
                    className={s.iconBtn}
                    aria-label={"Remover item " + (i + 1)}
                    disabled={items.length === 1}
                    onClick={() =>
                      setItems((rows) => rows.filter((_, idx) => idx !== i))
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
                <label>
                  Produto ou serviço
                  <input
                    required
                    value={row.name}
                    maxLength={180}
                    onChange={(e) => changeItem(i, { name: e.target.value })}
                  />
                </label>
                <label>
                  Descrição do item
                  <textarea
                    rows={2}
                    maxLength={1200}
                    value={row.description}
                    onChange={(e) =>
                      changeItem(i, { description: e.target.value })
                    }
                  />
                </label>
                <div className={s.columns}>
                  <label>
                    Quantidade
                    <input
                      type="number"
                      min="1"
                      max="100000"
                      step="1"
                      required
                      value={row.quantity || ""}
                      onChange={(e) =>
                        changeItem(i, { quantity: Number(e.target.value) })
                      }
                    />
                  </label>
                  <label>
                    Valor unitário (R$)
                    <input
                      type="number"
                      min="0"
                      step=".01"
                      required
                      value={row.unitCents / 100}
                      onChange={(e) =>
                        changeItem(i, {
                          unitCents: Math.round(Number(e.target.value) * 100),
                        })
                      }
                    />
                  </label>
                </div>
              </div>
            ))}
            <div className={s.actions}>
              <button
                type="button"
                className={s.secondary}
                disabled={items.length >= 100}
                onClick={() => setItems((list) => [...list, emptyItem()])}
              >
                <Plus size={15} /> Item manual
              </button>
              {products.length > 0 && (
                <select
                  aria-label="Adicionar do catálogo"
                  value=""
                  disabled={items.length >= 100}
                  onChange={(e) => {
                    const p = products.find((x) => x.id === e.target.value);
                    if (p) {
                      const item = {
                        productId: p.id,
                        name: p.name,
                        description: p.description,
                        unitCents: p.unitCents,
                        quantity: 1,
                      };
                      setItems((old) =>
                        old.length === 1 && !old[0]?.name
                          ? [item]
                          : [...old, item],
                      );
                    }
                  }}
                >
                  <option value="">Adicionar do catálogo</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {brl(p.unitCents)}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </section>
          <section className={s.panel}>
            <h2>
              <Clock size={18} /> Prazos e condições
            </h2>
            <label>
              Prazo de criação ou entrega
              <textarea
                name="deliveryTerms"
                maxLength={3000}
                rows={2}
                defaultValue={content?.deliveryTerms}
              />
            </label>
            <label>
              Notas para o cliente
              <textarea
                name="terms"
                rows={3}
                maxLength={5000}
                defaultValue={content?.terms}
              />
            </label>
          </section>
        </div>
        <aside className={s.side}>
          <section className={s.quoteSummary} aria-label="Resumo comercial">
            <div className={s.quoteSummaryIntro}>
              <small>Total da proposta</small>
              <output>{brl(total(items))}</output>
            </div>
            {namedItems.length > 0 ? (
              <ul className={s.quoteSummaryItems}>
                {namedItems.map((item, i) => (
                  <li key={i}>
                    <span>{item.quantity} × {item.name.trim() || "Item "+(i+1)}</span>
                    <strong>{brl(item.quantity * item.unitCents)}</strong>
                  </li>
                ))}
              </ul>
            ) : <p>Os itens adicionados aparecem aqui.</p>}
          </section>
          <section className={s.panel}>
            <h2><CalendarClock size={18} /> Validade e pagamento</h2>
            <label>
              Validade da proposta
              <input
                name="validUntil"
                required
                type="date"
                defaultValue={initial?.validUntil || futureDate(today, 7)}
              />
            </label>
            <label>
              Vencimento da cobrança
              <input
                name="dueDate"
                required
                type="date"
                defaultValue={initial?.dueDate || futureDate(today, 14)}
              />
            </label>
            <label>
              Forma de pagamento
              <select
                name="billingType"
                defaultValue={content?.billingType || "PIX"}
              >
                {Object.entries(paymentMethods).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <p className={s.muted}>
              O aceite da proposta autoriza a cobrança no Asaas.
            </p>
            {error && <p role="alert">{error}</p>}
            <button type="submit" className={s.primary} disabled={busy}>
              <Save size={16} />
              {busy ? "Salvando…" : "Salvar rascunho"}
            </button>
          </section>
        </aside>
      </form>
      {editCustomer && snapshot && (
        <ProfileDialog
          contact={snapshot.contact}
          onClose={() => setEditCustomer(false)}
          onSaved={() => {
            setEditCustomer(false);
            setRevision((v) => v + 1);
          }}
        />
      )}
      {newContact && (
        <NewContactDialog
          onCreated={choose}
          onOpenExisting={choose}
          onClose={() => setNewContact(false)}
        />
      )}
    </main>
  );
}
