import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, FilePenLine, FileSignature, MapPin, MessageCircle, Package, Send, UsersRound, Wheat } from "lucide-react";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { statuses } from "@/lib/proposals";
import { formatMoneyCents } from "@/lib/money";
import { PageHeader } from "@/components/ui/page-header";
import { BusinessMetric, BusinessNavigation, BusinessSection, BusinessSummary, BusinessWorkspace } from "@/components/ui/business-workspace";
import { buttonVariants } from "@/components/ui/button";
import { requireVertical } from "@/server/verticals/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { uazEnabled } from "@/server/uazapi/settings";
import { tasksEnabled } from "@/server/tasks/access";
import { formFieldClass } from "@/components/ui/form-field";
import { PageControls } from "@/components/ui/page-controls";
import { EmptyState } from "@/components/ui/empty-state";
import { RecordStatus } from "@/components/ui/record-status";
import { agendaEnabled } from "@/server/agenda/flag";
import { listProducts } from "@/server/proposals/service";
import { Quotes } from "./quotes";
import { agroCatalog, agroQuotes, agroSummary, agroPageSize, properties, type AgroProduct, type AgroProperty } from "@/server/agro/service";
import { AgroDialog } from "./dialog";
import { PropertyContacts } from "./property-contacts";

const input = formFieldClass;
const label = "grid min-w-0 gap-1 text-sm font-medium";
const link = buttonVariants({ variant: "outline", size: "sm" });

function PropertyFields({ row }: { row?: AgroProperty }) {
  return <>
    <input type="hidden" name="id" value={row?.id ?? ""}/>
    <label className={label}>Nome da propriedade<input name="name" className={input} defaultValue={row?.name} maxLength={160} required data-dialog-autofocus/></label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Município e UF<input name="municipality" className={input} defaultValue={row?.municipality} maxLength={180}/></label>
      <label className={label}>Área em hectares<input name="area" className={input} inputMode="decimal" defaultValue={row?.area?.replace(".",",") ?? ""}/></label>
      <label className={label}>Culturas<input name="crops" className={input} defaultValue={row?.crops} maxLength={180}/></label>
      <label className={label}>Safra<input name="season" className={input} defaultValue={row?.season} maxLength={180}/></label>
    </div>
    <PropertyContacts initial={row?.contacts.map(({id,name})=>({id,name})) ?? []}/>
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

const querySchema = z.object({
  guia:z.enum(["propriedades","catalogo","cotacoes"]).catch("propriedades"),
  busca:z.string().trim().transform(value=>value.slice(0,100)).catch(""),
  contato:z.string().trim().min(1).max(150).optional(),
  propriedade:z.uuid().optional(),
  produto:z.uuid().optional(),
  situacao:z.enum(["draft","published","accepted","followup",""]).catch(""),
  lista:z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).catch(1),
  whatsapp:z.literal("1").optional().catch(undefined),
  pagina:z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).catch(1),
});
const number = new Intl.NumberFormat("pt-BR",{maximumFractionDigits:2});

export default async function Agro({ searchParams }: { searchParams: Promise<z.input<typeof querySchema>> }) {
  const actor = await requireVertical("agro");
  const org = actor.organizationId;
  const parsed = querySchema.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const query = parsed.data;
  const catalog = query.guia === "catalogo";
  const quoting = query.guia === "cotacoes";
  const propertyId = !catalog && !quoting ? query.propriedade : undefined;
  const productId = catalog ? query.produto : undefined;
  const contactId = !catalog && !quoting ? query.contato : undefined;
  const search = propertyId || productId ? "" : query.busca;
  const page = productId ? 1 : query.pagina;
  const canEdit = canUseModule(actor,"agro",true);
  const canContact = canUseModule(actor,"contacts");
  const canEditProperty = canEdit && canContact;
  const canCatalog = canUseModule(actor,"proposals") && await proposalsEnabled(org);
  const canQuote = canCatalog && canUseModule(actor,"proposals",true);
  const canSeeQuotes = canContact && canCatalog;
  const canTask = canContact && canUseModule(actor,"tasks",true) && await tasksEnabled(org);
  const agenda = canUseModule(actor,"calendar") && agendaEnabled();
  if (quoting && !canSeeQuotes) notFound();
  const [rows,products,quotes,summary] = await Promise.all([
    canContact && !catalog && !quoting ? properties(org,search,contactId,propertyId,propertyId?1:page) : [],
    canCatalog && catalog ? agroCatalog(org,search,query.whatsapp==="1",page,productId) : [],
    canSeeQuotes && (quoting || propertyId) ? agroQuotes(org,search,page,propertyId,quoting ? query.situacao || undefined : undefined) : [],
    agroSummary(org,canContact,canCatalog),
  ]);
  if (propertyId && !rows.length && canContact) notFound();
  const choices = propertyId && rows.length && canQuote ? await listProducts(org) : [];
  const base = catalog ? "/agro?guia=catalogo" : quoting ? "/agro?guia=cotacoes" : "/agro";
  const filtered = !!(search || contactId || productId || (catalog && query.whatsapp) || (quoting && query.situacao));
  const next = (quoting || propertyId ? quotes : catalog ? products : rows).length > agroPageSize;
  const propertyLink = (id?:string) => {
    const params = new URLSearchParams();
    if (id) params.set("propriedade",id);
    if (contactId) params.set("contato",contactId);
    if (query.busca) params.set("busca",query.busca);
    const listPage = propertyId ? query.lista : page;
    if (listPage>1) params.set(id ? "lista" : "pagina",String(listPage));
    return "/agro"+(params.size?"?"+params:"");
  };
  const pageLink = (index:number) => {
    const params = new URLSearchParams({pagina:String(index)});
    if (catalog || quoting) params.set("guia",query.guia);
    if (contactId) params.set("contato",contactId);
    if (propertyId) {
      params.set("propriedade",propertyId);
      if(query.lista>1) params.set("lista",String(query.lista));
      if(query.busca) params.set("busca",query.busca);
    }
    if (search) params.set("busca",search);
    if (catalog && query.whatsapp) params.set("whatsapp","1");
    if (quoting && query.situacao) params.set("situacao",query.situacao);
    return "/agro?"+params+(propertyId ? "#cotacoes" : "");
  };
  const pagination = <PageControls page={page}
    previous={page>1 && <Link href={pageLink(page-1)}><ChevronLeft aria-hidden/><span>Anterior</span></Link>}
    next={next && <Link href={pageLink(page+1)}><span>Próxima</span><ChevronRight aria-hidden/></Link>}/>;
  const quoteList = <Quotes rows={quotes.slice(0,agroPageSize)} agenda={agenda} edit={canQuote} detail={!!propertyId} filtered={filtered && !propertyId}/>;
  return <BusinessWorkspace>
    <PageHeader businessModule icon={Wheat} title={propertyId ? rows[0]?.name ?? "Agro" : "Agro"}
      description={propertyId ? "Propriedade rural, contatos e histórico de cotações." : "Organize propriedades, catálogo comercial e cotações da sua carteira rural."}
      actions={propertyId ? <Link className={buttonVariants({variant:"outline"})} href={propertyLink()}><ChevronLeft size={15} aria-hidden/>Voltar às propriedades</Link>
        : quoting && canQuote ? <Link href="/agro" className={buttonVariants()}>Escolher propriedade</Link>
        : catalog && canEdit && canQuote ? <AgroDialog title="Novo produto" primary>
        <input type="hidden" name="kind" value="new-product"/>
        <label className={label}>Nome do produto<input name="name" className={input} required maxLength={180} data-dialog-autofocus/></label>
        <label className={label}>Preço unitário (R$)<input name="price" className={input} inputMode="decimal" required placeholder="0,00"/></label>
        <label className={label}>Descrição<textarea name="description" className={input} rows={3} maxLength={1200}/></label>
      </AgroDialog> : !catalog && !quoting && canEditProperty && <AgroDialog title="Nova propriedade" primary>
        <PropertyFields/>
      </AgroDialog>}/>
    <BusinessNavigation label="Áreas do Agro">
      <Link href="/agro" aria-current={!catalog && !quoting ? "page" : undefined}><MapPin size={15} aria-hidden/>Propriedades</Link>
      <Link href="/agro?guia=catalogo" aria-current={catalog ? "page" : undefined}><Package size={15} aria-hidden/>Catálogo</Link>
      {canSeeQuotes && <Link href="/agro?guia=cotacoes" aria-current={quoting ? "page" : undefined}><FileSignature size={15} aria-hidden/>Cotações</Link>}
      {canCatalog && <Link href="/propostas"><FilePenLine size={15} aria-hidden/>Propostas</Link>}
    </BusinessNavigation>
    {!propertyId && <BusinessSummary>
      {quoting && summary.quotes ? <>
        {([
          ["draft","Rascunhos",FilePenLine],["published","Publicadas",Send],
          ["followup","Retornos pendentes",CalendarClock],["accepted","Aceitas",CheckCircle2],
        ] as const).map(([status,title,Icon])=>{
          const active=query.situacao===status;
          const value=summary.quotes![status];
          return <Link key={status} href={active?base:base+"&situacao="+status} aria-current={active?"page":undefined}>
            <BusinessMetric icon={Icon} label={title} value={value} attention={status==="followup"&&value>0}/>
          </Link>;
        })}
      </> : catalog && summary.products ? <>
        <Link href={base} aria-current={!query.whatsapp&&!filtered?"page":undefined}><BusinessMetric icon={Package} label="Produtos ativos" value={summary.products.count}/></Link>
        <Link href={query.whatsapp?base:base+"&whatsapp=1"} aria-current={query.whatsapp?"page":undefined}>
          <BusinessMetric icon={MessageCircle} label="Para carrosséis do WhatsApp" value={summary.products.featured}/>
        </Link>
      </> : !catalog && summary.farms ? <>
        <BusinessMetric icon={MapPin} label="Propriedades" value={summary.farms.count}/>
        <BusinessMetric icon={UsersRound} label="Contatos vinculados" value={summary.farms.people}/>
        <BusinessMetric icon={Wheat} label="Área informada" value={number.format(summary.farms.area)+" ha"}/>
        {summary.quotes && <Link href="/agro?guia=cotacoes&situacao=published"><BusinessMetric icon={FileSignature} label="Cotações publicadas" value={summary.quotes.published}/></Link>}
      </> : null}
    </BusinessSummary>}
    <BusinessSection title={quoting ? "Cotações por propriedade" : catalog ? "Catálogo comercial" : propertyId ? "Dados da propriedade" : "Propriedades rurais"} actions={
      !propertyId && (catalog ? canCatalog : canContact) && <form action="/agro" className="flex flex-wrap items-center gap-2">
        {(catalog || quoting) && <input type="hidden" name="guia" value={query.guia}/>}
        {contactId && <input type="hidden" name="contato" value={contactId}/>}
        <input key={search} type="search" name="busca" className={input+" sm:w-64"} defaultValue={search} maxLength={100}
          aria-label={quoting ? "Buscar cotações" : catalog ? "Buscar produtos" : "Buscar propriedades"}
          placeholder={quoting ? "Cotação, cliente ou propriedade" : catalog ? "Produto, SKU ou categoria" : "Propriedade, cliente ou safra"}/>
        {quoting && <select key={query.situacao} className={input+" sm:w-auto"} name="situacao" defaultValue={query.situacao} aria-label="Situação da cotação">
          <option value="">Todas as situações</option>
          <option value="followup">Retornos pendentes</option>
          {Object.entries(statuses).map(([value,name])=><option value={value} key={value}>{name}</option>)}
        </select>}
        {catalog && <label className="flex items-center gap-2 text-sm">
          <input key={query.whatsapp ?? "all"} className="accent-primary" type="checkbox" name="whatsapp" value="1" defaultChecked={!!query.whatsapp}/>
          Para WhatsApp
        </label>}
        <button className={buttonVariants({variant:"outline"})}>Buscar</button>
        {filtered && <Link className={buttonVariants({variant:"ghost"})} href={base}>Limpar</Link>}
      </form>
    }>
      {quoting ? <>
        {query.situacao==="followup" && <p className="text-sm text-text-2">Cotações enviadas, com retorno para hoje ou em atraso e ainda dentro da validade. Conclua o retorno na proposta.</p>}
        {quoteList}
      </> : catalog ? <>
        {canQuote && <div><Link href="/propostas?catalogo=1" className={link}>Gerenciar produtos em Propostas</Link></div>}
        {!canCatalog && <p className="text-sm text-text-3">O catálogo usa os produtos do módulo Propostas. Verifique a ativação e as permissões dessa área.</p>}
        {canCatalog && !products.length && <EmptyState icon={Package} title="Nenhum produto encontrado"
          description={filtered?"Confira a busca ou limpe os filtros.":"Os produtos cadastrados em Propostas também aparecem aqui."}/>}
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {products.slice(0,agroPageSize).map(product => <article key={product.id} className="grid content-start gap-2 rounded-xl border bg-background p-4">
            <h3 className="break-words font-semibold">{product.name}</h3>
            <RecordStatus tone={product.shareOnWhatsApp && product.imageUrl ? "active" : "neutral"}>
              {product.shareOnWhatsApp && product.imageUrl ? "Disponível para carrossel" : "Fora dos carrosséis"}
            </RecordStatus>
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
        {!rows.length && <EmptyState icon={MapPin} title={canContact ? "Nenhuma propriedade encontrada" : "Propriedades indisponíveis"}
          description={!canContact ? "O acesso a Contatos é necessário para consultar as propriedades." : filtered
            ? "Tente outro município, nome de cliente, cultura ou safra." : "Vincule uma propriedade aos contatos do CRM para acompanhar visitas e cotações."}/>}
        <div className="grid gap-3">
          {rows.slice(0,agroPageSize).map(row => <article key={row.id} className="rounded-xl border bg-background">
            <header className="flex flex-wrap items-center justify-between gap-2 rounded-t-xl bg-subtle px-4 py-3">
              <div className="min-w-0">
                <h3 className="break-words font-semibold">{row.name}</h3>
                <p className="break-words text-sm text-text-3">{[row.municipality,row.crops,row.season,row.area && number.format(Number(row.area))+" ha"].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {!propertyId && <Link href={propertyLink(row.id)} className={link}>Abrir propriedade</Link>}
                {canEditProperty && <AgroDialog title="Editar propriedade" trigger="Editar"><PropertyFields row={row}/></AgroDialog>}
              </div>
            </header>
            <div className="grid gap-3 p-4">
              {row.notes && <p className={"whitespace-pre-wrap break-words text-sm"+(propertyId?"":" line-clamp-2")}>{row.notes}</p>}
              {!row.contacts.length && <p className="text-sm text-text-2">Nenhum contato ativo vinculado.</p>}
              {row.contacts.map(contact => <div key={contact.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-b-0 last:pb-0">
                <Link href={"/contacts?"+new URLSearchParams({contato:contact.id})} className="break-words text-sm font-medium hover:underline">{contact.name}</Link>
                <div className="flex flex-wrap gap-2">
                  {canUseModule(actor,"inbox") && <Link className={link} href={"/inbox?"+new URLSearchParams({contact:contact.id})}>Abrir conversa</Link>}
                  {contact.leadId && canUseModule(actor,"pipeline") && <Link className={link} href={"/pipeline?"+new URLSearchParams({oferta:contact.leadId})}>Ver negociação</Link>}
                  {canTask && <Link className={link} href={"/tarefas?"+new URLSearchParams({nova:"1",tipo:"contact",origem:contact.id,titulo:"Visita · "+row.name})}><CalendarDays size={15}/>Planejar visita</Link>}
                </div>
              </div>)}
              {canQuote && !propertyId && !!row.contacts.length && <div>
                <Link className="text-sm font-medium text-brand-text hover:underline" href={propertyLink(row.id)+"#nova-cotacao"}>Nova cotação</Link>
              </div>}
              {canQuote && propertyId && row.contacts.length > 0 && <form action="/propostas" id="nova-cotacao" className="flex min-w-0 scroll-mt-4 flex-wrap items-end gap-2 border-t pt-3">
                <input type="hidden" name="nova" value="1"/><input type="hidden" name="agro" value={row.id}/>
                <label className={label+" flex-[1_1_12rem]"}>Cliente<select className={input} name="contactId" defaultValue={contactId}>
                  {row.contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
                </select></label>
                <label className={label+" flex-[1_1_12rem]"}>Produto inicial<select className={input} name="produto">
                  <option value="">Selecionar na proposta</option>
                  {choices.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select></label>
                <button className={buttonVariants({size:"sm"})}>Nova cotação</button>
              </form>}
            </div>
          </article>)}
        </div>
      </>}
      {!propertyId && pagination}
    </BusinessSection>
    {propertyId && canSeeQuotes && <BusinessSection title="Cotações da propriedade" id="cotacoes">
      {quoteList}
      {pagination}
    </BusinessSection>}
  </BusinessWorkspace>;
}
