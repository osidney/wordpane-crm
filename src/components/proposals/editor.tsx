"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  ContactRound,
  FileText,
  Package,
  Plus,
  Save,
  Trash2,
  UserPlus,
} from "lucide-react";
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
  type Field,
  type Item,
  type Product,
  type Document,
} from "@/lib/proposals";
import type { ContactProfile } from "@/lib/contact-profile";
import { PageHead, write } from "./shared";
import s from "./proposals.module.css";
type Selected = {
  contact: { id: string; name: string; phone: string | null };
  profile: ContactProfile;
};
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
export function ProposalEditor({
  contactId,
  initial,
  products,
  today,
}: {
  contactId?: string;
  initial?: Document & { contactId: string; visibleFields: Field[] };
  products: Product[];
  today: string;
}) {
  const router = useRouter();
  const [customer, setCustomer] = useState(
      initial?.contactId || contactId || "",
    ),
    [query, setQuery] = useState(""),
    [newContact, setNewContact] = useState(false);
  const [items, setItems] = useState<Item[]>(initial?.items || [emptyItem()]),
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
  const options = useData<{ contacts: Selected["contact"][] }>(
    !customer ? "/api/contacts?page=1&q=" + encodeURIComponent(query) : null,
  );
  const selected = useData<Selected>(
    customer
      ? "/api/contacts/" + encodeURIComponent(customer) + "/profile"
      : null,
    revision,
  );
  const choose = (id: string) => {
    setCustomer(id);
    setNewContact(false);
    setQuery("");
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
    setBusy(true);
    setError("");
    const data = new FormData(form),
      string = (k: string) => String(data.get(k) || "");
    const value: ProposalInput = {
      contactId: customer,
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
    phone: snapshot?.contact.phone || "",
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
  return (
    <main className={s.workspace}>
      <Link
        className={s.back}
        href={initial ? "/propostas?id=" + initial.id : "/propostas"}
      >
        <ArrowLeft size={15} /> Propostas
      </Link>
      <PageHead
        title={initial ? "Editar proposta" : "Nova proposta"}
        subtitle="Prepare o escopo, os valores e as condições para o cliente."
      />
      <form
        className={s.editor}
        onSubmit={(e) => {
          e.preventDefault();
          void save(e.currentTarget);
        }}
      >
        <div className={s.stack}>
          <section className={s.panel}>
            <h2>
              <ContactRound size={18} /> Cliente
            </h2>
            {!customer ? (
              <div className={s.stack}>
                <div className={s.actions}>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Buscar nome ou telefone"
                    aria-label="Buscar contato"
                  />
                  <button
                    type="button"
                    className={s.secondary}
                    onClick={() => setNewContact(true)}
                  >
                    <UserPlus size={15} /> Cadastrar contato
                  </button>
                </div>
                {options.error && <p role="alert">{options.error}</p>}
                <div className={s.picker}>
                  {options.data?.contacts.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => choose(c.id)}
                    >
                      <strong>{c.name || c.phone}</strong>
                      <small>{c.phone}</small>
                    </button>
                  ))}
                  {options.data && !options.data.contacts.length && (
                    <p>Nenhum contato encontrado.</p>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className={s.customerCard}>
                  <div>
                    <small>Cliente selecionado</small>
                    <button
                      type="button"
                      onClick={() => setEditCustomer(true)}
                      disabled={!snapshot}
                    >
                      <strong>
                        {snapshot?.contact.name || "Contato selecionado"}
                      </strong>
                    </button>
                  </div>
                  <div className={s.actions}>
                    <button
                      type="button"
                      className={s.secondary}
                      disabled={!snapshot}
                      onClick={() => setEditCustomer(true)}
                    >
                      Editar cadastro
                    </button>
                    <button
                      className={s.secondary}
                      type="button"
                      onClick={() => setRevision((v) => v + 1)}
                    >
                      Atualizar dados
                    </button>
                    <button
                      type="button"
                      className={s.secondary}
                      onClick={() => setCustomer("")}
                    >
                      Trocar contato
                    </button>
                  </div>
                  <RegistrationLink
                    key={customer}
                    id={customer}
                    phone={snapshot?.contact.phone}
                  />
                </div>
                {selected.error && <p role="alert">{selected.error}</p>}
                <fieldset>
                  <legend>Dados exibidos na proposta e no PDF</legend>
                  <div className={s.checks}>
                    {Object.entries(fields).map(([key, label]) => {
                      const field = key as Field;
                      return (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={visible.includes(field)}
                            onChange={(e) =>
                              setVisible((old) =>
                                e.target.checked
                                  ? [...old, field]
                                  : old.filter((f) => f !== field),
                              )
                            }
                          />
                          <span>
                            {label}
                            <small>{values[field] || "Sem cadastro"}</small>
                          </span>
                        </label>
                      );
                    })}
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
                defaultValue={initial?.title}
                placeholder="Ex.: Implantação do CRM"
              />
            </label>
            <label>
              Descrição
              <textarea
                name="description"
                rows={3}
                maxLength={8000}
                defaultValue={initial?.description}
              />
            </label>
          </section>
          <section className={s.panel}>
            <h2>
              <Package size={18} /> Produtos e serviços
            </h2>
            {items.map((row, i) => (
              <div className={s.itemEditor} key={i}>
                <div className={s.panelHead}>
                  <b>Item {i + 1}</b>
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
                defaultValue={initial?.deliveryTerms}
              />
            </label>
            <label>
              Notas para o cliente
              <textarea
                name="terms"
                rows={3}
                maxLength={5000}
                defaultValue={initial?.terms}
              />
            </label>
          </section>
        </div>
        <aside className={s.side}>
          <section className={s.panel}>
            <h2>
              <FileText size={18} /> Resumo comercial
            </h2>
            <small>
              {items.filter((i) => i.name.trim()).length} item(ns) na proposta
            </small>
            <div className={s.total}>
              <span>Total</span>
              <strong>{brl(total(items))}</strong>
            </div>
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
                defaultValue={initial?.billingType || "PIX"}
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
