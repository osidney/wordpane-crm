"use client";
import { ContactProposals } from "./proposal-deal";
import { ProposalDirectory } from "./proposal-directory";
import { searchKey } from "./directory";
import { PageHeader } from "@/components/ui/page-header";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Package,
  Plus,
  Search,
  Trash2,
  Pencil,
  FileText,
} from "lucide-react";
import {
  brl,
  type Product,
  type Summary,
} from "@/lib/proposals";
import { write } from "./shared";
import s from "./proposals.module.css";

function Catalog({ products }: { products: Product[] }) {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const shown = products.filter(item => searchKey(item.name + " " + item.description).includes(searchKey(term)));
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
        <label className={s.search}>
          <Search size={15} aria-hidden />
          <input type="search" aria-label="Buscar no catálogo" placeholder="Buscar produto ou serviço" value={term} onChange={e=>setTerm(e.target.value)} />
        </label>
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
      {products.length > 0 && !shown.length && <p role="status">Nenhum item encontrado.</p>}
      {shown.map((p) => (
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
  leadId,
  selectedId,
  canEdit = false,
  catalog,
  canPublishToWhatsApp = false,
  today,
}: {
  list: Summary[];
  products: Product[];
  contactId?: string;
  leadId?: string;
  selectedId?: string;
  canEdit?: boolean;
  catalog: boolean;
  canPublishToWhatsApp?: boolean;
  today: string;
}) {
  const [showDetails, setShowDetails] = useState(true);
  const contactQuery = contactId
    ? "&contactId=" + encodeURIComponent(contactId) + (leadId ? "&leadId=" + encodeURIComponent(leadId) : "")
    : "";
  return (
    <main className={s.workspace}>
      <div className="wp-workbar">
        <PageHeader
          title="Propostas"
          description="Acompanhe negociações, prazos de aceite e valores aprovados."
          actions={canEdit && <Link className={s.primary} href={"/propostas?nova=1" + contactQuery}>
            <Plus size={17} aria-hidden /> Nova proposta
          </Link>}
        />
        <nav className={s.tabs} aria-label="Seções de propostas">
          <Link
            aria-current={!catalog ? "page" : undefined}
            href={
              contactId
                ? "/propostas?" + contactQuery.slice(1)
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
          {contactId && !!list.length && <div className="flex flex-wrap items-center justify-between gap-3">
            {showDetails && <Link href="/propostas" className={s.back}>Ver todos os contatos</Link>}
            <button type="button" className={s.secondary} onClick={() => setShowDetails(v => !v)}>
              {showDetails ? "Ver lista e filtros" : "Comparar propostas"}
            </button>
          </div>}
          {showDetails && contactId && !!list.length
            ? <ContactProposals key={JSON.stringify([contactId,leadId,selectedId])}
                list={list} selectedId={selectedId} today={today} canEdit={canEdit} />
            : <ProposalDirectory list={list} today={today} contactId={contactId} leadId={leadId} canEdit={canEdit} />}
        </>
      )}
    </main>
  );
}
