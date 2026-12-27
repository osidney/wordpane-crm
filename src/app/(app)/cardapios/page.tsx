import { RecordStatus } from "@/components/ui/record-status";
import { MaskedInput } from "@/components/ui/masked-input";
import { uazEnabled } from "@/server/uazapi/settings";
import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary, BusinessSection as ScheduleBlock } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlarmClock, ChevronLeft, ChevronRight, Truck, Clock3, ExternalLink, PackageCheck, Plus, ShoppingBag, Utensils } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { PageHeader } from "@/components/ui/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/fields";
import { PageControls } from "@/components/ui/page-controls";
import { getSql } from "@/lib/db";
import { businessSchedule } from "@/lib/business-agenda";
import { dayIsoInTz } from "@/lib/time/slots";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { asaasEnabled } from "@/server/asaas/access";
import { foodQuery, orderFilters, menuMatches, queueMetricFilters } from "./filters";
import { canUseModule } from "@/lib/auth/crm-access";
import { foodKinds,foodSources,foodStates,moneyFood,payStates,type Product } from "@/lib/food";
import { ifoodDisputes,ifoodOn,ifoodReasons } from "@/server/food/ifood";
import { foodCatalog,foodMetrics,foodQueueTotals,foodShops,nextFoodStates,orderPageSize,staffOrderDetail,staffOrders,type OrderState,type Zone } from "@/server/food/service";
import { requireVertical } from "@/server/verticals/access";
import { createFoodShop,manageFood } from "./actions";
import { FoodMetrics } from "./metrics";
import { FoodRecipe } from "./recipe";
import { RefreshFoodOrder } from "../../cardapio/[slug]/pedido/[id]/payment";

const path="/cardapios";
const tabs={pedidos:"Fila de pedidos",cardapio:"Cardápio",entrega:"Áreas de entrega",loja:"Configurações da loja",resultados:"Resultados",ifood:"iFood"} as const;
const muted="text-sm text-text-2";
const badge="inline-flex items-center rounded-lg bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text";
const actionLink=buttonVariants({variant:"outline",size:"sm"});
const days=["Seg","Ter","Qua","Qui","Sex","Sáb","Dom"];
const initialDate=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"});
type Query=Record<string,string|string[]|undefined>;

function CheckField({name,checked,children}:{name:string;checked?:boolean;children:React.ReactNode}){
  return <label className="flex gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={checked}/>{children}</label>;
}
function ProductInputs({item}:{item?:Product}){
  return <>
    {item&&<input type="hidden" name="product" value={item.id}/>}
    <div className="grid gap-3 sm:grid-cols-2">
      <ScheduleLabel title="Nome do item"><input name="name" className={field} maxLength={100} required defaultValue={item?.name}/></ScheduleLabel>
      <ScheduleLabel title="Categoria"><input name="category" className={field} maxLength={60} required defaultValue={item?.category} placeholder="Ex. Lanches"/></ScheduleLabel>
      <ScheduleLabel title="Preço base em reais"><input name="price" inputMode="decimal" className={field} required defaultValue={item?(item.price/100).toFixed(2):undefined}/></ScheduleLabel>
      <ScheduleLabel title="URL da foto"><input name="photo" type="url" className={field} maxLength={1000} defaultValue={item?.photo} placeholder="https://"/></ScheduleLabel>
    </div>
    <ScheduleLabel title="Descrição"><textarea name="description" className={field} rows={2} maxLength={450} defaultValue={item?.description}/></ScheduleLabel>
    <FoodRecipe initial={item?.recipe}/>
    <CheckField name="available" checked={item?.available??true}>Disponível no cardápio</CheckField>
  </>;
}
function ZoneInputs({zone}:{zone?:Zone}){
  return <>
    {zone&&<input type="hidden" name="zone" value={zone.id}/>}
    <ScheduleLabel title="Nome da área"><input name="name" className={field} maxLength={80} placeholder="Ex. Centro" required defaultValue={zone?.name}/></ScheduleLabel>
    <div className="grid gap-3 sm:grid-cols-2">
      <ScheduleLabel title="CEP inicial"><input name="first" inputMode="numeric" className={field} maxLength={9} required defaultValue={zone?String(zone.first).padStart(8,"0"):""}/></ScheduleLabel>
      <ScheduleLabel title="CEP final"><input name="last" inputMode="numeric" className={field} maxLength={9} required defaultValue={zone?String(zone.last).padStart(8,"0"):""}/></ScheduleLabel>
      <ScheduleLabel title="Taxa em reais"><input name="fee" inputMode="decimal" className={field} required defaultValue={zone?(zone.fee/100).toFixed(2):undefined}/></ScheduleLabel>
      <ScheduleLabel title="Minutos de entrega"><input name="minutes" type="number" min={0} max={720} className={field} required defaultValue={zone?.minutes??15}/></ScheduleLabel>
    </div>
    {zone&&<CheckField name="active" checked={zone.active}>Área ativa</CheckField>}
  </>;
}
const changeLabel:Partial<Record<OrderState,string>>={preparing:"Iniciar preparo",ready:"Marcar como pronto",dispatched:"Despachar",completed:"Concluir pedido",cancelled:"Cancelar pedido"};

export default async function FoodAdmin({searchParams}:{searchParams:Promise<Query>}){
  const [actor,raw]=await Promise.all([requireVertical("food"),searchParams]);
  const parsed=foodQuery.safeParse(raw.estado==="atrasados"?{...raw,estado:undefined,prazo:"atrasados"}:raw);
  if(!parsed.success)notFound();
  const query=parsed.data;
  const org=actor.organizationId,write=canUseModule(actor,"food",true),config=write&&canUseModule(actor,"settings",true);
  const finance=asaasEnabled()&&canUseModule(actor,"finance",true),contacts=canUseModule(actor,"contacts"),inbox=canUseModule(actor,"inbox");
  const shops=await foodShops(org);
  const shop=query.loja?shops.find(item=>item.id===query.loja):shops[0];
  if(query.loja&&!shop)notFound();
  const tab=query.guia&&Object.hasOwn(tabs,query.guia)?query.guia as keyof typeof tabs:"pedidos";
  const agenda=agendaEnabled()&&canUseModule(actor,"calendar");
  const filters=orderFilters(query,contacts),contact=filters.contato;
  const queue = { search:query.busca, source:query.origem };
  const menuFilters:Record<string,string>={};
  if(query.busca)menuFilters.busca=query.busca;
  if(query.disponibilidade)menuFilters.disponibilidade=query.disponibilidade;
  const href=(tabName:keyof typeof tabs,extra:Record<string,string>={})=>path+"?"+new URLSearchParams({loja:shop?.id??"",guia:tabName,...extra});
  const [catalog,orders,summary,selected,metrics,disputes,settings]=await Promise.all([
    shop&&["cardapio","entrega"].includes(tab)?foodCatalog(shop.id,false):null,
    shop&&tab==="pedidos"?staffOrders(org,shop.id,contact,{...queue,state:query.prazo?undefined:query.estado,late:!!query.prazo,page:query.pagina}):[],
    shop&&tab==="pedidos"?foodQueueTotals(org,shop.id,contact,queue):null,
    shop&&tab==="pedidos"&&query.pedido?staffOrderDetail(org,shop.id,query.pedido,contact):null,
    shop&&tab==="resultados"?foodMetrics(org,shop.id):null,
    shop&&shop.merchant&&tab==="ifood"?ifoodDisputes(org,shop.id):[],
    agenda&&tab==="pedidos"&&query.pedido?getSettings(org):null,
  ]);
  const canLink=write&&contacts&&selected&&selected.source!=="ifood"&&!selected.conversation;
  const teamContacts=canLink?await getSql()<{id:string;name:string}[]>`
    select c.id,c.name from contact c where c.organization_id=${org} and c.archived_at is null
      and (strpos(lower(c.name),lower(${query.cliente}))>0 or c.id=${selected.contact??""})
      and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
    order by (c.id=${selected.contact??""}) desc,c.name,c.id limit 100`:[];
  const reasons=selected?.source==="ifood"&&write&&nextFoodStates(selected).includes("cancelled")&&shop
    ? await ifoodReasons(org,shop.id,selected.id).catch(()=>[]) : [];
  const chosen=catalog?.menu.find(item=>item.id===query.produto);
  const date=shop?new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:shop.timezone}):initialDate;
  const action=(op:string)=>manageFood.bind(null,shop?.id??"",op);
  const shown=orders.slice(0,orderPageSize);
  const menu=menuMatches(catalog?.menu??[],query.busca,query.disponibilidade);
  const listPage=(page:number)=>href("pedidos",{...filters,pagina:String(page)})+"#fila";
  const pendingCommand=!!(selected?.command&&selected.commandAt&&Date.now()-Date.parse(selected.commandAt)<60_000);
  const options=selected&&!pendingCommand?nextFoodStates(selected):[];
  return <BusinessWorkspace>
    <PageHeader businessModule icon={Utensils} title="Cardápio e Pedidos" description={shop?"Gerencie o cardápio e acompanhe a cozinha.":"Configure seu canal próprio de pedidos."}
      actions={shop?.published?<Link className={actionLink} href={"/cardapio/"+shop.slug} target="_blank" rel="noopener noreferrer">Ver cardápio <ExternalLink size={15}/></Link>:null}/>
    {shops.length>0&&<div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-card p-3" aria-label="Lojas">
      {shops.map(item=><Link key={item.id} href={href(tab,{loja:item.id,...(contact?{contato:contact}:{})})} className={buttonVariants({variant:item.id===shop?.id?"default":"outline",size:"sm",className:"h-auto min-h-9 max-w-full whitespace-normal break-all text-left"})}
        aria-current={item.id===shop?.id?"page":undefined}>{item.name}</Link>)}
      {write&&!query.nova&&<Link className={actionLink} href={href(tab,{nova:"sim"})+"#nova-loja"}><Plus size={15} aria-hidden/>Adicionar loja</Link>}
    </div>}
    {shop&&write&&query.nova&&<ScheduleBlock title="Adicionar loja" id="nova-loja"
      actions={<Link className={actionLink} href={href(tab)}>Cancelar</Link>}><NewShop/></ScheduleBlock>}
    {!shop&&<ScheduleBlock title="Primeira loja">{write?<NewShop/>:<p className={muted}>Nenhuma loja cadastrada.</p>}</ScheduleBlock>}
    {shop&&<>
      <BusinessNavigation label="Seções de Cardápio e Pedidos">
        {Object.entries(tabs).map(([key,label])=><Link key={key}
          href={href(key as keyof typeof tabs)} aria-current={key===tab?"page":undefined}>{label}</Link>)}
      </BusinessNavigation>
      {tab==="pedidos"&&<>
        <RefreshFoodOrder/>
        <BusinessSummary>
          {([{label:"Novos",state:"new",icon:ShoppingBag},{label:"Em preparo",state:"preparing",icon:Clock3},
            {label:"Prontos",state:"ready",icon:PackageCheck},{label:"Em entrega",state:"dispatched",icon:Truck}] as const)
            .map(({label,state,icon:Icon})=><Link key={state} prefetch={false} aria-current={filters.estado===state?"page":undefined} href={href("pedidos",queueMetricFilters(filters,state))}>
              <BusinessMetric label={label} value={summary?.[state]??0} icon={Icon} attention={state==="new"&&!!summary?.new}/>
            </Link>)}
          <Link prefetch={false} aria-current={query.prazo?"page":undefined} href={href("pedidos",queueMetricFilters(filters,"atrasados"))}>
            <BusinessMetric label="Fora do prazo" value={summary?.late??0} icon={AlarmClock} attention={!!summary?.late}/>
          </Link>
        </BusinessSummary>
        {query.pedido&&!selected&&<p role="status" className={muted}>Pedido indisponível para esta loja ou contato. <Link className="underline" href={href("pedidos")}>Ver a fila da loja</Link></p>}
        <div className={"grid items-start gap-4 " + (selected ? "xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" : "")}>
          <ScheduleBlock id="fila" title={contact?"Pedidos do contato":"Fila da cozinha"}
            actions={contact ? <Link className={actionLink} href={"/contacts?contato="+encodeURIComponent(contact)}>Abrir contato</Link>:
              !shop.published&&write ? <Link className={actionLink} href={href("loja")}>Configurar loja</Link>:undefined}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={badge}>{shop.paused?"Pedidos pausados":shop.published?"Cardápio publicado":"Cardápio em rascunho"}</span>
              {write&&<ActionForm action={action("pause")} label={shop.paused?"Retomar pedidos":"Pausar novos pedidos"} secondary>
                <input type="hidden" name="pause" value={shop.paused?"no":"yes"}/>
              </ActionForm>}
            </div>
            <form action={path} key={href("pedidos",filters)} className="flex flex-wrap items-end gap-2 [&>label]:flex-[1_1_9rem]">
              <input type="hidden" name="loja" value={shop.id}/>{contact&&<input type="hidden" name="contato" value={contact}/>}
              <ScheduleLabel title="Número ou cliente"><input type="search" name="busca" className={field} defaultValue={query.busca} maxLength={100} placeholder="Ex. #125 ou Ana"/></ScheduleLabel>
              <ScheduleLabel title="Situação do pedido"><select name="estado" className={field} defaultValue={filters.prazo??filters.estado??""}><option value="">Todas</option>
                <option value="atrasados">Fora do prazo</option>
                {Object.entries(foodStates).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></ScheduleLabel>
              <ScheduleLabel title="Origem"><select name="origem" className={field} defaultValue={query.origem??""}><option value="">Todas</option>
                {Object.entries(foodSources).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></ScheduleLabel>
              <Button variant="outline">Filtrar</Button>
              {Object.keys(filters).length>0&&<Link className={buttonVariants({variant:"ghost"})} href={href("pedidos")}>Limpar filtros</Link>}
            </form>
            {shown.length?<ul className="divide-y">{shown.map(o=>{
              const active = ["new","preparing","ready","dispatched"].includes(o.state);
              const stamp = o.scheduled ?? (active?o.estimate:o.at);
              return <li key={o.id}>
                <Link prefetch={false} href={href("pedidos",{...filters,pedido:o.id})+"#pedido"} aria-current={o.id===selected?.id?"true":undefined} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="min-w-0 flex-[1_1_12rem]">
                    <strong className="text-sm">#{o.number} · {o.buyer}</strong>
                    <small className="mt-1 block text-xs text-text-2">{foodSources[o.source]} · {foodKinds[o.fulfillment]}</small>
                  </span>
                  <time className={"flex min-w-0 flex-col gap-1 text-xs tabular-nums "+(o.late?"text-danger-text":"text-text-2")} dateTime={new Date(stamp).toISOString()}>
                    <strong>{o.late?"Fora do prazo":o.scheduled?"Agendado":active?"Previsão":"Recebido"}</strong>
                    {date.format(new Date(stamp))}
                  </time>
                  <span className="ml-auto flex flex-wrap items-center justify-end gap-2 text-sm">
                    <strong>{moneyFood(o.total)}</strong>
                    <RecordStatus tone={o.state==="new"?"attention":active?"active":"neutral"}>{foodStates[o.state]}</RecordStatus>
                  </span>
                </Link>
              </li>;
            })}</ul>:
              <p className={muted}>{Object.keys(filters).length?"Nenhum pedido encontrado. Altere os filtros para ampliar a consulta.":"Os novos pedidos aparecerão aqui."}</p>}
            <PageControls page={query.pagina} label="Paginação dos pedidos"
              previous={query.pagina>1&&<Link href={listPage(query.pagina-1)}><ChevronLeft aria-hidden/>Anterior</Link>}
              next={orders.length>orderPageSize&&<Link href={listPage(query.pagina+1)}>Próxima<ChevronRight aria-hidden/></Link>}/>
          </ScheduleBlock>
          {selected&&<ScheduleBlock key={selected.id} id="pedido" title={"Pedido #"+selected.number} actions={<Link className={actionLink} href={href("pedidos",filters)+"#fila"}>Voltar à fila</Link>}>
            <div className="flex flex-wrap gap-2"><span className={badge}>{foodStates[selected.state]}</span><span className={badge}>{foodSources[selected.source]}</span><span className={badge}>{payStates[selected.payState as keyof typeof payStates]}</span></div>
            <p className={muted}>{selected.buyer} · {foodKinds[selected.fulfillment]} · {selected.scheduled?"Agendado para ":"Previsão em "}{date.format(new Date(selected.scheduled??selected.estimate))}</p>
            {selected.address&&<p className="break-words text-sm">{selected.address}</p>}
            <ul className="divide-y rounded-xl border px-3">{selected.lines.map((line,index)=><li key={index} className="flex justify-between gap-2 py-2 text-sm">
              <div><strong>{line.qty}× {line.name}{line.size?" · "+line.size:""}</strong><p className={muted}>{line.extras.join(", ")}{line.note?" · "+line.note:""}</p></div>
              <span>{moneyFood(line.cents*line.qty)}</span>
            </li>)}</ul>
            {selected.notes&&<p className={muted}>{selected.notes}</p>}
            <div className="flex justify-between font-bold"><span>Total do pedido</span><span>{moneyFood(selected.total)}</span></div>
            {!!selected.fee&&<p className={muted}>Entrega de {moneyFood(selected.fee)} incluída no total.</p>}
            <div className="flex flex-wrap gap-2">
              {contacts&&selected.contact&&<Link className={actionLink} href={"/contacts?contato="+encodeURIComponent(selected.contact)}>Abrir contato</Link>}
              {contacts&&selected.contact&&<Link className={actionLink} href={"/negocios?guia=clientes&contato="+encodeURIComponent(selected.contact)}>Histórico do cliente</Link>}
              {inbox&&selected.conversation&&<Link className={actionLink} href={"/inbox?conversation="+encodeURIComponent(selected.conversation)}>Abrir conversa</Link>}
              {settings&&!["completed","cancelled"].includes(selected.state)&&<Link className={actionLink} href={businessSchedule("food",dayIsoInTz(new Date(selected.scheduled??selected.estimate),settings.timezone))}>Ver na Agenda</Link>}
              {shop.published&&selected.source!=="ifood"&&<Link className={actionLink} href={"/cardapio/"+shop.slug+"/pedido/"+selected.id} target="_blank" rel="noopener noreferrer">Acompanhamento público</Link>}
              {finance&&selected.paymentUrl&&<a className={actionLink} href={selected.paymentUrl} target="_blank" rel="noopener noreferrer">Ver cobrança Pix</a>}
            </div>
            {selected.events.length>0&&<details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm font-semibold">Histórico do pedido</summary>
              <ol className="mt-2 divide-y">{selected.events.map(event=><li key={event.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{event.state==="receipt"?"Pagamento recebido":foodStates[event.state]}</span>
                <time className={muted} dateTime={new Date(event.at).toISOString()}>{date.format(new Date(event.at))}</time>
              </li>)}</ol>
            </details>}
            {write&&<>
              {selected.payment==="onsite"&&selected.payState==="onsite"&&!["awaiting","cancelled"].includes(selected.state)&&
                <ActionForm action={action("receipt")} label="Confirmar pagamento recebido"><input type="hidden" name="order" value={selected.id}/></ActionForm>}
              {selected.payState==="review"&&<p role="status" className="rounded-xl border bg-muted p-3 text-sm">Confira o recebimento ou o estorno no Asaas antes de encerrar a conciliação.</p>}
              {pendingCommand&&<p className={muted}>Enviado ao iFood. Aguardando confirmação da plataforma.</p>}
              {!pendingCommand&&selected.source==="ifood"&&selected.state==="new"&&<ActionForm action={action("ifoodCommand")} label="Confirmar no iFood">
                <input type="hidden" name="order" value={selected.id}/><input type="hidden" name="next" value="confirm"/>
              </ActionForm>}
              <div className="flex flex-wrap items-start gap-2">
                {options.filter(next=>next!=="completed"||selected.payState!=="onsite").map(next=>selected.source==="ifood"&&next==="cancelled"&&!reasons.length?null:
                  <ActionForm key={next} action={action(selected.source==="ifood"?"ifoodCommand":"transition")} label={changeLabel[next]??foodStates[next]} secondary={next==="cancelled"}>
                    <input type="hidden" name="order" value={selected.id}/><input type="hidden" name="next" value={next}/>
                    {selected.source==="ifood"&&next==="cancelled"&&<ScheduleLabel title="Motivo do cancelamento"><select className={field} name="reason" required defaultValue=""><option value="">Selecione</option>{reasons.map(reason=><option key={reason.code} value={reason.code}>{reason.label}</option>)}</select></ScheduleLabel>}
                  </ActionForm>)}
              </div>
              {canLink&&<details open={!!query.cliente} className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Vincular ao contato</summary>
                <form action={path+"#pedido"} className="mt-3 flex flex-wrap items-end gap-2">
                  {Object.entries({loja:shop.id,...filters,pedido:selected.id}).map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}
                  <ScheduleLabel title="Buscar contato"><input type="search" name="cliente" maxLength={100} className={field} defaultValue={query.cliente} placeholder="Nome no CRM"/></ScheduleLabel>
                  <Button variant="outline">Buscar</Button>
                </form>
                {teamContacts.length?<div className="mt-2"><ActionForm action={action("link")} label="Vincular contato" secondary>
                  <input type="hidden" name="order" value={selected.id}/>
                  <ScheduleLabel title="Contato do CRM"><select name="contact" className={field} required defaultValue={selected.contact??""}><option value="">Selecione</option>
                    {teamContacts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></ScheduleLabel>
                </ActionForm></div>:<p className={muted}>Nenhum contato encontrado. Tente outro nome.</p>}
              </details>}
            </>}
          </ScheduleBlock>}
        </div>
      </>}
      {tab==="cardapio"&&catalog&&<div className="grid items-start gap-4 lg:grid-cols-2">
        <ScheduleBlock title="Itens do cardápio" actions={write&&<Link className={actionLink} href={href("cardapio",menuFilters)+"#item"}><Plus size={15}/> Novo item</Link>}>
          <form action={path} key={href("cardapio",menuFilters)} className="flex flex-wrap items-end gap-2 [&>label]:flex-[1_1_9rem]">
            <input type="hidden" name="loja" value={shop.id}/><input type="hidden" name="guia" value="cardapio"/>
            <ScheduleLabel title="Item ou categoria"><input type="search" name="busca" className={field} defaultValue={query.busca} maxLength={100}/></ScheduleLabel>
            <ScheduleLabel title="Disponibilidade"><select name="disponibilidade" className={field} defaultValue={query.disponibilidade??""}>
              <option value="">Todos</option><option value="disponivel">Disponíveis</option><option value="esgotado">Esgotados</option></select></ScheduleLabel>
            <Button variant="outline">Filtrar</Button>
            {Object.keys(menuFilters).length>0&&<Link href={href("cardapio")} className={actionLink}>Limpar filtros</Link>}
          </form>
          {!menu.length&&<p className={muted}>{catalog.menu.length?"Nenhum item encontrado com esses filtros.":"Nenhum item cadastrado."}</p>}
          <ul className="divide-y">{menu.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <Link className="font-semibold text-brand-text hover:underline" aria-current={chosen?.id===item.id?"true":undefined} href={href("cardapio",{...menuFilters,produto:item.id})+"#item"}>{item.name}</Link>
            <span className={muted}>{item.category} · {moneyFood(item.price)}</span>
            {item.available && actor.role === "owner" && uazEnabled() && <Link className={actionLink}
              href={"/settings/modules/uazapi/catalog?"+new URLSearchParams({produto:item.id})}>Publicar no WhatsApp</Link>}
            {write?<ActionForm action={action("availability")} label={item.available?"Marcar esgotado":"Repor item"} secondary>
              <input type="hidden" name="product" value={item.id}/><input type="hidden" name="available" value={item.available?"no":"yes"}/>
            </ActionForm>:<span className={badge}>{item.available?"Disponível":"Esgotado"}</span>}
          </li>)}</ul>
        </ScheduleBlock>
        {!write&&chosen&&<ScheduleBlock id="item" title={chosen.name}>
          <p className={muted}>{chosen.category} · {moneyFood(chosen.price)} · {chosen.available?"Disponível":"Esgotado"}</p>
          {chosen.description&&<p className="text-sm">{chosen.description}</p>}
          {chosen.recipe.sizes.length>0&&<p className={muted}>Tamanhos · {chosen.recipe.sizes.map(size=>size.name).join(", ")}</p>}
          {chosen.recipe.groups.map(group=><p className={muted} key={group.id}>{group.name} · {group.options.map(extra=>extra.name).join(", ")}</p>)}
        </ScheduleBlock>}
        {write&&<ScheduleBlock id="item" title={chosen?"Editar "+chosen.name:"Novo item"}>
          <ActionForm key={chosen?.id??"new"} action={action("product")} label={chosen?"Salvar item":"Cadastrar item"}><ProductInputs item={chosen}/></ActionForm>
        </ScheduleBlock>}
      </div>}
      {tab==="entrega"&&catalog&&<div className="grid items-start gap-4 lg:grid-cols-2">
        <ScheduleBlock title="Áreas cadastradas">
          {catalog.delivery.length?catalog.delivery.map(zone=><details className="rounded-xl border p-3" key={zone.id}>
            <summary className="cursor-pointer font-semibold">{zone.name} · {moneyFood(zone.fee)}{!zone.active?" · Inativa":""}</summary>
            <p className={muted}>CEP {String(zone.first).padStart(8,"0")} a {String(zone.last).padStart(8,"0")} · {zone.minutes} min</p>
            {write&&<div className="mt-2"><ActionForm action={action("zone")} label="Salvar área" secondary><ZoneInputs zone={zone}/></ActionForm></div>}
          </details>):<p className={muted}>Cadastre uma faixa de CEP para habilitar entregas.</p>}
        </ScheduleBlock>
        {write&&<ScheduleBlock title="Nova área de entrega"><ActionForm action={action("zone")} label="Cadastrar área"><ZoneInputs/></ActionForm></ScheduleBlock>}
      </div>}
      {tab==="loja"&&<ScheduleBlock title="Canal próprio">
        <p className={muted}>{shop.published ? <Link href={"/cardapio/"+shop.slug} className="text-brand-text underline">/cardapio/{shop.slug}</Link> : "Cardápio em rascunho · /cardapio/"+shop.slug}</p>
        <p className={muted}>{shop.weekdays.map(day=>days[day-1]).join(", ")} · {shop.opens.slice(0,5)} às {shop.closes.slice(0,5)} · {shop.timezone}</p>
        {write&&<ActionForm action={action("shop")} label="Salvar loja">
          <div className="grid gap-3 sm:grid-cols-2">
            <ScheduleLabel title="Nome da loja"><input className={field} name="name" required maxLength={100} defaultValue={shop.name}/></ScheduleLabel>
            <ScheduleLabel title="URL do logo"><input className={field} name="logo" type="url" maxLength={1000} defaultValue={shop.logo} placeholder="https://"/></ScheduleLabel>
            <ScheduleLabel title="WhatsApp da loja"><MaskedInput mask="phone" className={field} name="phone" inputMode="tel" maxLength={30} defaultValue={shop.phone}/></ScheduleLabel>
            <ScheduleLabel title="Endereço para retirada"><input className={field} name="pickupAddress" maxLength={240} defaultValue={shop.pickupAddress}/></ScheduleLabel>
            <ScheduleLabel title="Abre às"><input className={field} name="opens" required type="time" defaultValue={shop.opens.slice(0,5)}/></ScheduleLabel>
            <ScheduleLabel title="Fecha às"><input className={field} name="closes" required type="time" defaultValue={shop.closes.slice(0,5)}/></ScheduleLabel>
            <ScheduleLabel title="Tempo médio de preparo (min)"><input className={field} name="prep" type="number" min={5} max={1440} required defaultValue={shop.prep}/></ScheduleLabel>
            <ScheduleLabel title="Capacidade da fila"><input className={field} name="capacity" type="number" min={1} max={1000} required defaultValue={shop.capacity}/></ScheduleLabel>
          </div>
          <fieldset className="flex flex-wrap gap-3"><legend className="mb-2 text-sm font-semibold">Dias de atendimento</legend>{days.map((day,i)=><label key={day} className="flex gap-1 text-sm"><input type="checkbox" name="weekday" value={i+1} defaultChecked={shop.weekdays.includes(i+1)}/>{day}</label>)}</fieldset>
          <ScheduleLabel title="Descrição da loja"><textarea className={field} rows={2} name="description" maxLength={500} defaultValue={shop.description}/></ScheduleLabel>
          {finance?<ScheduleLabel title="Pix via Asaas"><select className={field} name="pix" defaultValue={shop.pix??""}><option value="">Desativado</option><option value="sandbox">Sandbox</option><option value="production">Produção</option></select></ScheduleLabel>:
            <input type="hidden" name="pix" value={shop.pix??""}/>}
          <div className="grid gap-2 sm:grid-cols-2">
            <CheckField name="published" checked={shop.published}>Publicar cardápio</CheckField>
            <CheckField name="pickup" checked={shop.pickup}>Permitir retirada</CheckField>
            <CheckField name="onsite" checked={shop.onsite}>Aceitar pagamento na entrega ou retirada</CheckField>
            <CheckField name="scheduled" checked={shop.scheduled}>Aceitar encomendas agendadas</CheckField>
            <CheckField name="notify" checked={shop.notify}>Avisar pelo WhatsApp quando o pedido estiver vinculado a uma conversa</CheckField>
          </div>
        </ActionForm>}
      </ScheduleBlock>}
      {tab==="resultados"&&metrics&&<ScheduleBlock title="Resultados dos últimos 30 dias">
        <FoodMetrics metrics={metrics}/>
      </ScheduleBlock>}
      {tab==="ifood"&&<div className="grid items-start gap-4 lg:grid-cols-2">
        <ScheduleBlock title="Integração iFood">
          <p className={muted}>{shop.merchant?"Loja conectada.":ifoodOn()?"Configure as credenciais da sua aplicação centralizada e o ID da loja autorizada.":"Disponível no ambiente autorizado após a habilitação da integração."}</p>
          {shop.synced&&<p className={muted}>Última consulta em {date.format(new Date(shop.synced))}</p>}
          {shop.syncError&&<p role="status" className={muted}>{shop.syncError}</p>}
          {config&&ifoodOn()&&<ActionForm action={action("ifood")} label="Conectar loja">
            <ScheduleLabel title="ID da loja iFood"><input name="merchant" className={field} defaultValue={shop.merchant??""} required/></ScheduleLabel>
            <ScheduleLabel title="Client ID"><input name="clientId" className={field} required autoComplete="off"/></ScheduleLabel>
            <ScheduleLabel title="Client Secret"><input name="clientSecret" type="password" className={field} required autoComplete="new-password"/></ScheduleLabel>
          </ActionForm>}
          {config&&shop.merchant&&<>
            {ifoodOn()&&<ActionForm action={action("ifoodPoll")} label="Consultar pedidos agora" secondary/>}
            <ActionForm action={action("ifood")} label="Desconectar loja" secondary><input type="hidden" name="disconnect" value="yes"/></ActionForm>
          </>}
        </ScheduleBlock>
        <ScheduleBlock title="Solicitações do iFood">
          {!disputes.length&&<p className={muted}>Nenhuma solicitação aguardando resposta.</p>}
          {disputes.map(item=><article key={item.id} className="space-y-2 rounded-xl border p-3">
            <Link className="font-bold text-brand-text" href={href("pedidos",{pedido:item.order})}>Abrir pedido</Link>
            <p className="break-words text-sm">{item.message}</p><p className={muted}>Responder até {date.format(new Date(item.deadline))}</p>
            {write&&<ActionForm action={action("ifoodAnswer")} label="Responder solicitação">
              <input type="hidden" name="dispute" value={item.id}/>
              <ScheduleLabel title="Decisão"><select name="decision" className={field}><option value="accept">Aceitar</option><option value="reject">Recusar</option></select></ScheduleLabel>
              {!!item.reasons.length&&<ScheduleLabel title="Motivo"><select className={field} name="reason" defaultValue=""><option value="">Selecione</option>{item.reasons.map(reason=><option value={reason} key={reason}>{reason}</option>)}</select></ScheduleLabel>}
            </ActionForm>}
          </article>)}
        </ScheduleBlock>
      </div>}
    </>}
  </BusinessWorkspace>;
}
function NewShop(){
  return <ActionForm action={createFoodShop} label="Criar loja">
    <div className="grid gap-3 sm:grid-cols-2">
      <ScheduleLabel title="Nome da loja"><input name="name" maxLength={100} required className={field}/></ScheduleLabel>
      <ScheduleLabel title="Endereço público da loja"><input name="slug" maxLength={64} required className={field} placeholder="minha-loja"/></ScheduleLabel>
    </div>
  </ActionForm>;
}
