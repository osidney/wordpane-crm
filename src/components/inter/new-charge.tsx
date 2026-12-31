import { useState, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, ContactRound, ReceiptText, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { formFieldClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { formatInput } from "@/components/ui/masked-input";
import type { InterChargeView, InterEnvironment, InterPayer } from "@/lib/inter";
import { formatMoneyCents, parseMoneyToCents } from "@/lib/money";
import { Alert, dateLabel, environmentLabel, problem, request, useQuery } from "./shared";
import s from "./inter.module.css";

const states = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
const today = () => new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());

function ContactSearch({ onPick }: { onPick: (payer: InterPayer) => void }) {
  const [search, setSearch] = useState("");
  const { data, loading, error } = useQuery<{ contacts: InterPayer[] }>(
    "/api/inter/contacts?" + new URLSearchParams({ q: search.trim() }), 0, 250,
  );
  return (
    <div className={s.stack}>
      <label className={s.search}>
        <Search size={16} aria-hidden />
        <Input type="search" aria-label="Buscar contato" placeholder="Buscar contato no CRM" data-dialog-autofocus
          maxLength={100} value={search} onChange={(e) => setSearch(e.target.value)} />
      </label>
      <Alert message={error} />
      {loading ? <p className={s.muted} role="status">Buscando contatos…</p> :
        data?.contacts.length === 0 ? <p className={s.muted} role="status">Nenhum contato encontrado. Confira o cadastro em Contatos.</p> :
        <div>
          {data?.contacts.map((person) => (
            <button key={person.contactId} type="button" className={s.person} onClick={() => onPick(person)}>
              <ContactRound size={18} aria-hidden />
              <span>
                <strong>{person.name || person.phone || "Contato"}</strong>
                <small>{[person.phone, person.email].filter(Boolean).join(" · ")}</small>
              </span>
              <ChevronRight size={16} aria-hidden />
            </button>
          ))}
        </div>
      }
    </div>
  );
}

type ChargeDraft = {
  amountCents: number;
  description: string;
  dueDate: string;
  payer: InterPayer;
};

export function NewCharge({
  local, environment, contact, onClose, onCreated,
}: {
  local: boolean;
  environment: InterEnvironment;
  contact: string;
  onClose: () => void;
  onCreated: (row: InterChargeView) => void;
}) {
  const [selectedId, setSelectedId] = useState(contact);
  const direct = useQuery<{ contacts: InterPayer[] }>(
    selectedId ? "/api/inter/contacts?id=" + encodeURIComponent(selectedId) : "",
  );
  const selected = selectedId && !direct.loading ? direct.data?.contacts[0] : undefined;
  const [draft, setDraft] = useState<ChargeDraft>();
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [requestId, setRequestId] = useState("");
  const production = !local && environment === "production";
  const title = production ? "Emitir cobrança" : local ? "Simular cobrança" : "Emitir no Sandbox";
  const step = review ? 3 : selected ? 2 : 1;
  const payer = draft?.payer ?? selected;
  const formId = "inter-charge";
  const environmentName = environmentLabel(environment, local);

  function prepare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const amountCents = parseMoneyToCents(value("amount"));
    if (!amountCents || amountCents < 250 || amountCents > 2_147_483_647) {
      setError("Informe um valor entre R$ 2,50 e R$ 21.474.836,47.");
      return;
    }
    const document = value("document").replace(/\D/g, "");
    if (![11, 14].includes(document.length)) {
      setError("Informe o CPF ou CNPJ completo.");
      return;
    }
    const next = {
      payer: {
        ...selected, document, phone: value("phone") || null, email: value("email") || null,
        name: value("name"), zip: value("zip").replace(/\D/g, ""),
        address: value("address"), number: value("number"), complement: value("complement"),
        district: value("district"), city: value("city"), state: value("state"),
      },
      amountCents, description: value("description"), dueDate: value("dueDate"),
    };
    if (!next.description || !next.payer.name || !next.payer.address || !next.payer.city || !next.payer.district || !next.payer.number) {
      setError("Preencha os campos obrigatórios do pagador e da cobrança.");
      return;
    }
    setError("");
    setDraft(next);
    if (!requestId) setRequestId(crypto.randomUUID());
    setReview(true);
  }

  async function issue() {
    if (!review || !draft || busy || !requestId) return;
    setBusy(true);
    setError("");
    try {
      const { charge } = await request<{ charge: InterChargeView }>("/api/inter", {
        ...draft, environment, requestId,
      });
      onCreated(charge);
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CrmDialog
      key={step}
      icon={ReceiptText}
      title={review ? "Revise a cobrança" : "Nova cobrança"}
      description={environmentName + " · Etapa " + step + " de 3 · " + (review ? "Confirmação" : selected ? "Dados da cobrança" : "Selecione um contato")}
      onClose={onClose} busy={busy} wide={step === 2}
      footer={selected && <>
        <Button type="button" variant="outline" disabled={busy} onClick={() => {
          setError("");
          if (review) setReview(false);
          else { setSelectedId(""); setDraft(undefined); setRequestId(""); }
        }}>
          <ArrowLeft size={15} aria-hidden />Voltar
        </Button>
        {review ? (
          <Button type="button" disabled={busy} onClick={issue}>
            {busy ? "Processando…" : title}
          </Button>
        ) : (
          <Button type="submit" form={formId}>Revisar cobrança<ChevronRight size={15} aria-hidden /></Button>
        )}
      </>}
    >
      {!selected || !payer ? (
        <div className={s.stack}>
          {direct.loading ? <p className={s.muted}>Carregando contato…</p> : <>
            {selectedId && <Alert message={direct.error || "Contato indisponível. Selecione outra pessoa."} />}
            <ContactSearch onPick={(person) => setSelectedId(person.contactId)} />
          </>}
        </div>
      ) : review && draft ? (
        <div className={s.stack}>
          <div className={s.summary}>
            <div>
              <span className={s.muted}>{payer.name}</span>
              <strong className="block text-2xl tracking-tight">{formatMoneyCents(draft.amountCents, "BRL")}</strong>
            </div>
            <span>Vence em {dateLabel(draft.dueDate)}</span>
          </div>
          <dl className={s.facts}>
            <div><dt>Descrição</dt><dd>{draft.description}</dd></div>
            <div><dt>CPF ou CNPJ</dt><dd>{formatInput(payer.document, "document")}</dd></div>
            {payer.phone && <div><dt>WhatsApp</dt><dd>{formatInput(payer.phone, "phone")}</dd></div>}
            {payer.email && <div><dt>E-mail</dt><dd>{payer.email}</dd></div>}
            <div><dt>Endereço</dt><dd>{[payer.address, payer.number, payer.complement,
              payer.district, payer.city + " – " + payer.state, payer.zip.replace(/^(\d{5})(\d{3})$/, "$1-$2")].filter(Boolean).join(", ")}</dd></div>
          </dl>
          <p className={production ? s.warning : s.notice}>
            {production
              ? "Ao emitir, você solicita uma cobrança real ao Inter. O Pix depende de uma chave cadastrada no banco. O envio da fatura ao cliente é manual."
              : "Esta operação é um teste. O cliente não receberá uma cobrança real."}
          </p>
          <Alert message={error} />
        </div>
      ) : (
        <form id={formId} className={s.stack} onSubmit={prepare}>
          <p className={s.muted}>Confira os dados de {selected.name || "contato"}. Os ajustes valem apenas para esta cobrança.</p>
          <div className={s.fields}>
            <label className={s.full}>Descrição
              <Input name="description" defaultValue={draft?.description} maxLength={78} required
                data-dialog-autofocus placeholder="Ex.: Manutenção mensal" />
            </label>
            <label>Valor (R$)
              <Input name="amount" placeholder="0,00" inputMode="decimal" required maxLength={14}
                pattern="(?:[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+)(?:[,.][0-9]{1,2})?"
                title="Use o formato 1.250,00"
                defaultValue={draft && (draft.amountCents / 100).toFixed(2).replace(".", ",")} />
            </label>
            <label>Vencimento
              <Input name="dueDate" type="date" required min={today()} defaultValue={draft?.dueDate} />
            </label>
          </div>
          <h3 className={s.subtitle}>Dados do pagador</h3>
          <div className={s.fields}>
            <label>Nome ou razão social
              <Input name="name" required defaultValue={payer.name} minLength={2} maxLength={100} />
            </label>
            <label>CPF ou CNPJ
              <Input name="document" mask="document" inputMode="numeric" required defaultValue={payer.document}
                pattern="[0-9.\/\-]+" maxLength={18} placeholder="Somente números" />
            </label>
            <label>WhatsApp (opcional)
              <Input name="phone" type="tel" defaultValue={payer.phone ?? ""} maxLength={25} placeholder="(00) 00000-0000" />
            </label>
            <label>E-mail (opcional)
              <Input name="email" type="email" defaultValue={payer.email ?? ""} maxLength={120} placeholder="nome@empresa.com.br" />
            </label>
            <label>CEP
              <Input name="zip" inputMode="numeric" required defaultValue={payer.zip}
                pattern="[0-9]{5}-?[0-9]{3}" maxLength={9} placeholder="00000-000" />
            </label>
            <label>Logradouro
              <Input name="address" required defaultValue={payer.address} maxLength={90} />
            </label>
            <label>Número
              <Input name="number" required defaultValue={payer.number} maxLength={10} />
            </label>
            <label>Complemento (opcional)
              <Input name="complement" defaultValue={payer.complement} maxLength={30} />
            </label>
            <label>Bairro
              <Input name="district" required defaultValue={payer.district} maxLength={60} />
            </label>
            <div className={s.city}>
              <label>Cidade
                <Input name="city" required defaultValue={payer.city} maxLength={60} />
              </label>
              <label>UF
                <select name="state" required defaultValue={payer.state} className={formFieldClass}>
                  <option value="">UF</option>
                  {states.map((state) => <option key={state}>{state}</option>)}
                </select>
              </label>
            </div>
          </div>
          <Alert message={error} />
        </form>
      )}
    </CrmDialog>
  );
}
