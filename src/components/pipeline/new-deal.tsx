"use client";

import { BriefcaseBusiness, Check, GitBranch, Link2, Plus, Search, UserPlus, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { parseMoneyToCents } from "@/lib/money";
import type { TeamDirectory } from "@/lib/work-queue";
import type { BoardLead } from "./pipeline-client";
import styles from "./new-deal.module.css";

type Person = { id: string; name: string; phone?: string | null; channel?: string };
type Options = {
  funnels: { id: string; name: string }[];
  stages: { id: string; name: string; funnelId: string }[];
  currency: string;
  services: string[];
  team: TeamDirectory;
};

export function NewDealButton({
  contactId, contactName, phone, label = "Nova negociação", className, variant, onCreated,
}: {
  contactId: string;
  contactName: string;
  phone?: string | null;
  label?: string;
  className?: string;
  variant?: "default" | "outline";
  onCreated?: (leadId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return <>
    <Button type="button" variant={variant} className={className} onClick={() => setOpen(true)}>
      <Plus size={16} aria-hidden />{label}
    </Button>
    {open && <NewDealDialog key={contactId} contact={{ id: contactId, name: contactName, phone }}
      onClose={() => setOpen(false)} onSaved={id => {
        setOpen(false);
        if (onCreated) onCreated(id);
        else router.push("/pipeline?oferta=" + encodeURIComponent(id) + "&entrada=" + encodeURIComponent(id));
      }} />}
  </>;
}

function ContactSearch({ onSelect, onNewContact }: {
  onSelect: (contact: Person) => void;
  onNewContact?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Person[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/pipeline/leads?q=" + encodeURIComponent(query), { signal: controller.signal });
        if (!res.ok) throw new Error();
        const { contacts } = await res.json() as { contacts: Person[] };
        if (!controller.signal.aborted) setResults(contacts);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query]);
  return <>
    <div className={styles.row}>
      <h3><UserRound size={17} aria-hidden />Cliente</h3>
      {onNewContact && <Button size="sm" variant="outline" type="button" onClick={onNewContact}>
        <UserPlus size={15} aria-hidden />Novo contato
      </Button>}
    </div>
    <div className="relative">
      <Search size={16} className="absolute left-3 top-3 text-text-3" aria-hidden />
      <Input autoFocus data-dialog-autofocus placeholder="Buscar por nome ou telefone" aria-label="Buscar contato"
        className="pl-9" maxLength={100} value={query}
        onChange={event => { setResults(undefined); setFailed(false); setQuery(event.target.value); }} />
    </div>
    <div className={styles.results}>
      {failed ? <p role="alert">Não foi possível buscar os contatos. Tente novamente.</p>
        : !results ? <p role="status">Buscando contatos…</p>
        : results.length === 0 ? <p role="status">Nenhum contato encontrado.</p>
        : results.map(person => <button key={person.id} type="button" onClick={() => onSelect(person)}>
          <strong>{person.name}</strong>
          <span>{[person.phone, person.channel].filter(Boolean).join(" · ")}</span>
        </button>)}
    </div>
  </>;
}

export function NewDealDialog({
  contact, initialStageId, editing, onNewContact, onClose, onSaved,
}: {
  contact?: Person;
  initialStageId?: string;
  editing?: BoardLead;
  onNewContact?: () => void;
  onClose: () => void;
  onSaved: (leadId: string) => void;
}) {
  const id = useId();
  const [person, setPerson] = useState(editing?.contact ?? contact);
  const [options, setOptions] = useState<Options>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [service, setService] = useState(editing?.serviceName ?? editing?.dealTitle ?? "");
  const [title, setTitle] = useState<string | undefined>(editing?.dealTitle ?? undefined);
  const [amount, setAmount] = useState("");
  const [cycle, setCycle] = useState(editing?.dealCycle ?? "once");
  const [funnel, setFunnel] = useState("");
  const [stage, setStage] = useState("");
  const [owner, setOwner] = useState("");
  const initialOwner = editing ? editing.dealOwnerId ?? "" : undefined;
  const requestId = useRef("");
  const pending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/pipeline/leads", { signal: controller.signal }).then(async res => {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Não foi possível carregar o funil.");
      if (controller.signal.aborted) return;
      const next = data as Options;
      const first = next.stages.find(item => item.id === initialStageId)
        ?? next.stages.find(item => item.funnelId === next.funnels[0]?.id) ?? next.stages[0];
      setOptions(next);
      setFunnel(first?.funnelId ?? "");
      setStage(first?.id ?? "");
      setOwner(initialOwner ?? next.team.current);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error && cause.message !== "Failed to fetch"
        ? cause.message : "Não foi possível carregar o funil. Tente novamente.");
    });
    return () => controller.abort();
  }, [initialStageId, initialOwner]);

  async function save(event: FormEvent) {
    event.preventDefault();
    event.stopPropagation();
    if (pending.current || !person || !options) return;
    const deal = { serviceName: service.trim(), dealTitle: (title ?? service).trim(), dealCycle: cycle, dealOwnerId: owner || null };
    if (!deal.serviceName || !deal.dealTitle) return setError("Informe o serviço e o título da negociação.");
    const amountCents = parseMoneyToCents(amount);
    if (!editing && amount.trim() && (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:[.,]\d{1,2})?$/.test(amount.trim()) ||
        amountCents === null || amountCents < 0 || amountCents > 2_147_483_647)) {
      return setError("Informe um valor entre 0 e 21.474.836,47.");
    }
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      if (!editing && !requestId.current) requestId.current = crypto.randomUUID();
      const res = await fetch(editing ? "/api/pipeline/leads/" + encodeURIComponent(editing.id) : "/api/pipeline/leads", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editing ? { deal } : {
          ...deal, amountCents, stageId: stage, funnelId: funnel, contactId: person.id, dealRequestId: requestId.current,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setError(result.error?.message || "Confira os dados da negociação.");
        return;
      }
      onSaved(editing?.id ?? result.id);
    } catch {
      setError("Não foi possível confirmar. Tente novamente para verificar a negociação.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return createPortal(<CrmDialog title={editing ? "Editar negociação" : "Nova negociação"}
    icon={BriefcaseBusiness} onClose={onClose} busy={busy}
    footer={<>
      <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancelar</Button>
      {person && <Button form={id} type="submit" disabled={!options || busy || (!editing && !stage)}>
        {editing ? <Check size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
        {busy ? "Salvando…" : editing ? "Salvar alterações" : "Criar negociação"}
      </Button>}
    </>}>
    <form id={id} className={styles.form} onSubmit={save}>
      {!person ? <ContactSearch onSelect={setPerson} onNewContact={onNewContact} /> : <>
        <div className={styles.contact}>
          <UserRound size={20} aria-hidden />
          <div><small>Cliente</small><strong>{person.name}</strong>{person.phone && <span>{person.phone}</span>}</div>
          {!contact && !editing && <Button type="button" size="sm" variant="outline" disabled={busy}
            onClick={() => { setPerson(undefined); setError(""); requestId.current = ""; }}>Trocar</Button>}
        </div>
        {!options && !error && <p role="status">Carregando opções…</p>}
        {options && <fieldset disabled={busy}>
          <h3><BriefcaseBusiness size={17} aria-hidden />{editing ? "Dados da negociação" : "Qual é a nova demanda?"}</h3>
          <label>Serviço ou produto
            <Input value={service} onChange={event => setService(event.target.value)} maxLength={120} required
              placeholder={options.services.length ? "Escolha ou digite um serviço" : "Digite o serviço ou produto"}
              list={options.services.length ? id + "services" : undefined} />
          </label>
          {options.services.length > 0 && <datalist id={id + "services"}>
            {options.services.map(item => <option key={item} value={item} />)}
          </datalist>}
          <label>Título da negociação
            <Input value={title ?? service} onChange={event => setTitle(event.target.value)} required maxLength={140} placeholder="Identificação no funil" />
          </label>
          <div className={styles.pair}>
            {!editing && <label>Valor ({options.currency})
              <Input value={amount} onChange={event => setAmount(event.target.value)} inputMode="decimal" placeholder="A definir" maxLength={16} />
            </label>}
            <label>Tipo de cobrança
              <select value={cycle} onChange={event => setCycle(event.target.value as "once" | "monthly")}>
                <option value="once">Pagamento único</option><option value="monthly">Mensal</option>
              </select>
            </label>
          </div>
          <h3><GitBranch size={17} aria-hidden />Organização comercial</h3>
          {!editing && <div className={styles.pair}>
            <label>Funil
              <select value={funnel} required onChange={event => {
                setFunnel(event.target.value);
                setStage(options.stages.find(item => item.funnelId === event.target.value)?.id ?? "");
              }}>
                {options.funnels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label>Etapa
              <select value={stage} required onChange={event => setStage(event.target.value)}>
                {!stage && <option value="">Sem etapas abertas</option>}
                {options.stages.filter(item => item.funnelId === funnel).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          </div>}
          <label>Responsável pela negociação
            <select value={owner} onChange={event => setOwner(event.target.value)}>
              <option value="">Usar responsável da ação ou conversa</option>
              {options.team.members.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          {!editing && <p className={styles.note}><Link2 size={17} aria-hidden />
            Um novo cartão será vinculado a {person.name}. As outras negociações manterão seus valores e etapas.
          </p>}
        </fieldset>}
      </>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  </CrmDialog>, document.body);
}
