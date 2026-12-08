import Link from "next/link";
import { CalendarDays, FileSignature, MapPin, Package, Wheat } from "lucide-react";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { statuses } from "@/lib/proposals";
import { formatMoneyCents } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { BusinessNavigation, BusinessSection, BusinessWorkspace } from "@/components/ui/business-workspace";
import { buttonVariants } from "@/components/ui/button";
import { requireVertical } from "@/server/verticals/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { uazEnabled } from "@/server/uazapi/settings";
import { tasksEnabled } from "@/server/tasks/access";
import { agroCatalog, agroQuotes, properties, type AgroProduct, type AgroProperty } from "@/server/agro/service";
import { AgroDialog } from "./dialog";
import { PropertyContacts } from "./property-contacts";

const input = "min-h-10 w-full rounded-xl border border-border-strong bg-background px-3 py-2 text-sm";
const label = "grid gap-1 text-sm font-medium";
const link = buttonVariants({ variant: "outline", size: "sm" });

function PropertyFields({ row }: { row?: AgroProperty }) {
  return <>
    <input type="hidden" name="id" value={row?.id ?? ""}/>
    <label className={label}>Nome da propriedade<input name="name" className={input} defaultValue={row?.name} maxLength={160} required data-dialog-autofocus/></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Município e UF<input name="municipality" className={input} defaultValue={row?.municipality} maxLength={180}/></label>
      <label className={label}>Área em hectares<input name="area" className={input} inputMode="decimal" defaultValue={row?.area ?? ""}/></label>
      <label className={label}>Culturas<input name="crops" className={input} defaultValue={row?.crops} maxLength={180}/></label>
      <label className={label}>Safra<input name="season" className={input} defaultValue={row?.season} maxLength={180}/></label>
    </div>
    <PropertyContacts initial={row?.contacts ?? []}/>
    <label className={label}>Observações<textarea className={input} name="notes" defaultValue={row?.notes} rows={3} maxLength={4000}/></label>
  </>;
}

function ProductFields({ product }: { product: AgroProduct }) {
  return <>
    <input type="hidden" name="kind" value="product"/><input type="hidden" name="id" value={product.id}/>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={label}>SKU<input className={input} name="sku" defaultValue={product.sku} maxLength={180}/></label>
      <label className={label}>Categoria<input className={input} name="category" defaultValue={product.category} maxLength={180}/></label>
    </div>
    <label className={label}>Unidade de venda<input className={input} name="unit" defaultValue={product.unit} maxLength={180} placeholder="Ex.: saco de 25 kg"/></label>
    <label className={label}>Endereço da imagem<input className={input} type="url" name="image" defaultValue={product.imageUrl} maxLength={2048} placeholder="https://"/></label>
    <label className="flex items-start gap-2 text-sm"><input className="mt-1 accent-primary" name="share" type="checkbox" defaultChecked={product.shareOnWhatsApp}/>
      Disponibilizar em carrosséis do WhatsApp quando houver uma imagem HTTPS
    </label>
  </>;
}

export default async function Agro({ searchParams }: {
  searchParams: Promise<{ guia?: string; busca?: string; propriedade?: string; contato?: string }>;
}) {
  const actor = await requireVertical("agro");
  const org = actor.organizationId;
  const query = await searchParams;
  const catalog = query.guia === "catalogo";
  const search = typeof query.busca === "string" ? query.busca.trim().slice(0,100) : "";
  const propertyId = z.uuid().safeParse(query.propriedade).data;
  const contactId = typeof query.contato === "string" ? query.contato : "";
  const canEdit = canUseModule(actor,"agro",true);
  const canContact = canUseModule(actor,"contacts");
  const canEditProperty = canEdit && canContact;
  const canCatalog = canUseModule(actor,"proposals") && await proposalsEnabled(org);
  const canQuote = canCatalog && canUseModule(actor,"proposals",true);
  const canTask = canUseModule(actor,"tasks",true) && await tasksEnabled(org);
  const [rows, products] = await Promise.all([
    canContact && !catalog ? properties(org,search,contactId || undefined,propertyId) : [],
    canCatalog ? agroCatalog(org,catalog ? search : "") : [],
  ]);
  const quotes = canCatalog ? await agroQuotes(org,rows.map(row => row.id)) : [];
  return <BusinessWorkspace>
    <PageHeader businessModule icon={Wheat} title="Agro" description="Organize propriedades, catálogo comercial e cotações da sua carteira rural."
      actions={catalog && canEdit && canQuote ? <AgroDialog title="Novo produto" primary>
        <input type="hidden" name="kind" value="new-product"/>
        <label className={label}>Nome do produto<input name="name" className={input} required maxLength={180} data-dialog-autofocus/></label>
        <label className={label}>Preço unitário (R$)<input name="price" className={input} inputMode="decimal" required placeholder="0,00"/></label>
        <label className={label}>Descrição<textarea name="description" className={input} rows={3} maxLength={1200}/></label>
      </AgroDialog> : !catalog && canEditProperty && <AgroDialog title="Nova propriedade" primary>
        <PropertyFields/>
      </AgroDialog>}/>
    <BusinessNavigation label="Áreas do Agro">
      <Link href="/agro" aria-current={!catalog ? "page" : undefined} className={link}><MapPin size={15}/>Propriedades</Link>
      <Link href="/agro?guia=catalogo" aria-current={catalog ? "page" : undefined} className={link}><Package size={15}/>Catálogo</Link>
      {canCatalog && <Link href="/propostas" className={link}><FileSignature size={15}/>Propostas</Link>}
    </BusinessNavigation>
    <BusinessSection title={catalog ? "Catálogo comercial" : "Propriedades rurais"} actions={
      <form action="/agro" className="flex flex-wrap gap-2">
        {catalog && <input type="hidden" name="guia" value="catalogo"/>}
        <input type="search" name="busca" className={input+" sm:w-60"} defaultValue={search}
          aria-label={catalog ? "Buscar produtos" : "Buscar propriedades"} placeholder={catalog ? "Produto, SKU ou categoria" : "Propriedade, município ou safra"}/>
        <button className={link}>Buscar</button>
      </form>
    }>
      {catalog ? <>
        {canQuote && <Link href="/propostas?catalogo=1" className={link}>Gerenciar produtos em Propostas</Link>}
        {!canCatalog && <p className="text-sm text-text-3">O catálogo usa os produtos do módulo Propostas. Verifique a ativação e as permissões dessa área.</p>}
        {canCatalog && !products.length && <p className="mt-3 text-sm text-text-3">Nenhum produto encontrado.</p>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {products.map(product => <article key={product.id} className="grid content-start gap-2 rounded-xl border bg-background p-4">
            <h3 className="break-words font-semibold">{product.name}</h3>
            <p className="text-sm text-text-3">{[product.sku,product.category,product.unit].filter(Boolean).join(" · ")}</p>
            <p className="text-sm font-medium">{formatMoneyCents(product.unitCents,"BRL")}</p>
            {product.description && <p className="line-clamp-3 break-words text-sm text-text-3">{product.description}</p>}
            <div className="flex flex-wrap gap-2">
              {canEdit && canQuote && <AgroDialog title="Detalhes comerciais do produto" trigger="Editar detalhes"><ProductFields product={product}/></AgroDialog>}
              {canQuote && <Link href={"/propostas?"+new URLSearchParams({nova:"1",produto:product.id})} className={link}>Cotar produto</Link>}
              {actor.role === "owner" && uazEnabled() && <Link className={link}
                href={"/settings/modules/uazapi/catalog?"+new URLSearchParams({produto:product.id})}>Publicar no WhatsApp</Link>}
            </div>
          </article>)}
        </div>
      </> : <>
        {!rows.length && <p className="rounded-xl bg-subtle p-4 text-sm text-text-3">{canContact ? "Nenhuma propriedade encontrada." : "O acesso a Contatos é necessário para consultar as propriedades."}</p>}
        <div className="grid gap-3">
          {rows.map(row => <article key={row.id} className="rounded-xl border bg-background">
            <header className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl bg-subtle px-4 py-3">
              <div className="min-w-0">
                <h3 className="break-words font-semibold">{row.name}</h3>
                <p className="break-words text-sm text-text-3">{[row.municipality,row.crops,row.season,row.area && row.area+" ha"].filter(Boolean).join(" · ")}</p>
              </div>
              {canEditProperty && <AgroDialog title="Editar propriedade" trigger="Editar"><PropertyFields row={row}/></AgroDialog>}
            </header>
            <div className="grid gap-3 p-4">
              {row.notes && <p className="whitespace-pre-wrap break-words text-sm">{row.notes}</p>}
              {row.contacts.map(contact => <div key={contact.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0">
                <span className="break-all text-sm font-medium">{contact.name}</span>
                <div className="flex flex-wrap gap-2">
                  {canUseModule(actor,"inbox") && <Link className={link} href={"/inbox?"+new URLSearchParams({contact:contact.id})}>Abrir conversa</Link>}
                  {contact.leadId && canUseModule(actor,"pipeline") && <Link className={link} href={"/pipeline?"+new URLSearchParams({oferta:contact.leadId})}>Ver negociação</Link>}
                  {canTask && <Link className={link} href={"/tarefas?"+new URLSearchParams({nova:"1",tipo:"contact",origem:contact.id,titulo:"Visita · "+row.name})}><CalendarDays size={15}/>Planejar visita</Link>}
                </div>
              </div>)}
              {quotes.some(quote => quote.propertyId === row.id) && <div className="flex flex-wrap gap-2" aria-label="Cotações da propriedade">
                {quotes.filter(quote => quote.propertyId === row.id).map(quote =>
                  <Link key={quote.id} className={link} href={"/propostas?id="+quote.id}>{quote.title} · {statuses[quote.status]}</Link>)}
              </div>}
              {canQuote && row.contacts.length > 0 && <form action="/propostas" className="flex flex-wrap items-end gap-2 border-t pt-3">
                <input type="hidden" name="nova" value="1"/><input type="hidden" name="agro" value={row.id}/>
                <label className={label}>Cliente<select className={input} name="contactId">
                  {row.contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
                </select></label>
                <label className={label}>Produto inicial<select className={input} name="produto">
                  <option value="">Selecionar na proposta</option>
                  {products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select></label>
                <button className={buttonVariants({size:"sm"})}>Nova cotação</button>
              </form>}
            </div>
          </article>)}
        </div>
      </>}
    </BusinessSection>
  </BusinessWorkspace>;
}
