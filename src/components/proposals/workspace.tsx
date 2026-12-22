"use client";
import { Metric, MetricGrid } from "@/components/ui/metric";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  CalendarClock,
  CircleCheck,
  UserRound,
  Package,
  Plus,
  Search,
  Trash2,
  Pencil,
  FileText,
} from "lucide-react";
import {
  brl,
  localDate,
  statuses,
  type Product,
  type Summary,
} from "@/lib/proposals";
import { PageHead, Status, write } from "./shared";
import s from "./proposals.module.css";

function searchable(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim();
}
function Catalog({ products }: { products: Product[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Product | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [removing, setRemoving] = useState<Product | null>(null);
  const empty: Product = { id: "", name: "", description: "", unitCents: 0 };
  async function save(form: HTMLFormElement) {
    if (!editing || busy) return;
    setError("");
    setBusy(true);
    const data = new FormData(form),
      item = {
        name: String(data.get("name")),
        description: String(data.get("description")),
        unitCents: Math.round(Number(data.get("price")) * 100),
      };
    try {
      await write(
        "/api/proposals/catalog" + (editing.id ? "/" + editing.id : ""),
        editing.id ? "PATCH" : "POST",
        item,
      );
      setEditing(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function archive(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await write("/api/proposals/catalog/" + id, "DELETE");
      setRemoving(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={s.panel}>
      <div className={s.panelHead}>
        <h2>
          <Package size={18} /> Catálogo de produtos e serviços <span className="wp-count">{products.length}</span>
        </h2>
        <button className={s.secondary} onClick={() => setEditing(empty)}>
          <Plus size={15} /> Novo item
        </button>
      </div>
      {editing && (
        <form
          key={editing.id}
          className={s.stack}
          onSubmit={(e) => {
            e.preventDefault();
            void save(e.currentTarget);
          }}
        >
          <div className={s.columns}>
            <label>
              Nome do produto ou serviço
              <input
                autoFocus
                required
                name="name"
                maxLength={180}
                defaultValue={editing.name}
              />
            </label>
            <label>
              Valor unitário (R$)
              <input
                required
                name="price"
                type="number"
                min="0"
                step=".01"
                defaultValue={editing.unitCents / 100}
              />
            </label>
          </div>
          <label>
            Descrição
            <textarea
              name="description"
              maxLength={1200}
              defaultValue={editing.description}
            />
          </label>
          <div className={s.actions}>
            <button className={s.primary} disabled={busy}>
              Salvar item
            </button>
            <button
              className={s.secondary}
              type="button"
              onClick={() => setEditing(null)}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
      {error && !removing && <p role="alert">{error}</p>}
      {products.map((p) => (
        <div className={s.entry} key={p.id}>
          <div>
            <strong>{p.name}</strong>
            <small>{p.description}</small>
          </div>
          <div className={s.actions}>
            {brl(p.unitCents)}
            <button
              className={s.iconBtn}
              onClick={() => setEditing(p)}
              aria-label={"Editar " + p.name}
            >
              <Pencil size={16} />
            </button>
            <button
              className={s.iconBtn}
              disabled={busy}
              onClick={() => { setError(""); setRemoving(p); }}
              aria-label={"Remover " + p.name}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      ))}
      {!products.length && !editing && (
        <p className={s.empty}>
          Cadastre os produtos e serviços que sua equipe inclui nas propostas.
        </p>
      )}
      {removing && (
        <CrmDialog confirmation="danger" title="Remover item do catálogo?" description={removing.name} icon={Trash2} busy={busy}
          onClose={() => setRemoving(null)}
          footer={<>
            <Button variant="outline" disabled={busy} onClick={() => setRemoving(null)}>Cancelar</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void archive(removing.id)}>{busy ? "Removendo…" : "Remover item"}</Button>
          </>}
        >
          <p className="text-sm text-text-2">As propostas já criadas preservam o item.</p>
          {error && <p className="mt-3 text-sm text-danger-text" role="alert">{error}</p>}
        </CrmDialog>
      )}
    </section>
  );
}
export function ProposalWorkspace({
  list,
  products,
  contactId,
  catalog,
  canPublishToWhatsApp = false,
  today,
}: {
  list: Summary[];
  products: Product[];
  contactId?: string;
  catalog: boolean;
  canPublishToWhatsApp?: boolean;
  today: string;
}) {
  const [search, setSearch] = useState(""),
    [status, setStatus] = useState("");
  const filtered = list.filter(
    (p) =>
      (!status || p.status === status) &&
      searchable([p.title, p.customerName, p.id].join(" ")).includes(
        searchable(search),
      ),
  );
  const contactQuery = contactId
    ? "&contactId=" + encodeURIComponent(contactId)
    : "";
  return (
    <main className={s.workspace}>
      <div className="wp-workbar">
        <PageHead
          title="Propostas"
          subtitle="Orçamentos, serviços e aceites dos clientes"
        >
          <Link className={s.primary} href={"/propostas?nova=1" + contactQuery}>
            <Plus size={17} /> Nova proposta
          </Link>
        </PageHead>
        <nav className={s.tabs} aria-label="Seções de propostas">
          <Link
            aria-current={!catalog ? "page" : undefined}
            href={
              contactId
                ? "/propostas?contactId=" + encodeURIComponent(contactId)
                : "/propostas"
            }
          >
            <FileText size={16} /> Propostas
          </Link>
          <Link
            aria-current={catalog ? "page" : undefined}
            href={"/propostas?catalogo=1" + contactQuery}
          >
            <Package size={16} /> Catálogo
          </Link>
        </nav>
      </div>
      {catalog ? (
        <>
          {canPublishToWhatsApp && <Link className={s.secondary} href="/settings/modules/uazapi/catalog">Catálogo do WhatsApp</Link>}
          <Catalog products={products} />
        </>
      ) : (
        <>
          <MetricGrid>
            <Metric label="Em rascunho" icon={FileText} value={list.filter(p => p.status === "draft").length} />
            <Metric label="Aguardando aceite" icon={CalendarClock} tone="blue"
              value={list.filter(p => p.status === "published" && p.validUntil >= today).length} />
            <Metric label="Valor aceito" icon={CircleCheck} tone="teal"
              value={brl(list.filter(p => p.status === "accepted").reduce((v, p) => v + p.totalCents, 0))} />
          </MetricGrid>
          <section className={s.panel + " " + s.directory}>
            <div className={s.panelHead}>
              <h2>
                {contactId ? "Propostas do contato" : "Todas as propostas"}
                <span className="wp-count" aria-live="polite">{filtered.length}</span>
              </h2>
              {contactId && (
                <Link className={s.secondary} href="/propostas">
                  Ver todos os contatos
                </Link>
              )}
              <div className={s.toolbar}>
                <label className={s.search}>
                  <Search size={15} />
                  <input
                    aria-label="Buscar propostas"
                    placeholder="Buscar por título, cliente ou código"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                {search && (
                  <button
                    type="button"
                    className={s.secondary}
                    onClick={() => setSearch("")}
                  >
                    Limpar busca
                  </button>
                )}
                <select
                  aria-label="Filtrar por situação"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="">Todas as situações</option>
                  {Object.entries(statuses).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className={s.proposalGrid}>
              {filtered.map((p) => (
                <Link href={"/propostas?id=" + p.id} className={s.proposalCard} key={p.id}>
                  <div className={s.proposalCardTop}>
                    <span className={s.proposalIcon}><FileText size={19} aria-hidden /></span>
                    <div className={s.proposalIdentity}>
                      <div className={s.proposalName}>
                        <strong>{p.title}</strong>
                        <Status status={p.status} expired={p.validUntil < today} />
                      </div>
                      <small><UserRound size={14} aria-hidden /> {p.customerName}</small>
                    </div>
                  </div>
                  <dl className={s.proposalDates}>
                    <div><dt>Validade</dt><dd>{localDate(p.validUntil)}</dd></div>
                    <div><dt>Vencimento</dt><dd>{localDate(p.dueDate)}</dd></div>
                  </dl>
                  <div className={s.proposalAmount}><small>Valor total</small><b>{brl(p.totalCents)}</b></div>
                  <div className={s.proposalCardFoot}>
                    <span>Abrir proposta <ArrowUpRight size={15} aria-hidden /></span>
                  </div>
                </Link>
              ))}
            </div>
            {!filtered.length && (
              <p className={s.empty + " grid justify-items-center gap-3"}>
                {list.length
                  ? "Nenhuma proposta corresponde ao filtro."
                  : "Nenhuma proposta cadastrada."}
                {!!list.length && <button className={s.secondary} onClick={() => { setSearch(""); setStatus(""); }}>Limpar filtros</button>}
              </p>
            )}
          </section>
        </>
      )}
    </main>
  );
}
