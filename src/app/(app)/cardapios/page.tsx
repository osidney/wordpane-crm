import { MaskedInput } from "@/components/ui/masked-input";
import { uazEnabled } from "@/server/uazapi/settings";
import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Clock3, ExternalLink, PackageCheck, Plus, ShoppingBag, Utensils } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ScheduleBlock, ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/workspace";
import { canUseModule } from "@/lib/auth/crm-access";
import { foodKinds,foodSources,foodStates,moneyFood,payStates,type Product } from "@/lib/food";
import { ifoodDisputes,ifoodOn,ifoodReasons } from "@/server/food/ifood";
import { foodCatalog,foodMetrics,foodShops,nextFoodStates,staffOrders,type OrderState,type Zone } from "@/server/food/service";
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
type Query={loja?:string;guia?:string;pedido?:string;contato?:string;produto?:string;estado?:string};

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
  const [actor,query]=await Promise.all([requireVertical("food"),searchParams]);
  const org=actor.organizationId,write=canUseModule(actor,"food",true),config=write&&canUseModule(actor,"settings",true);
  const finance=canUseModule(actor,"finance",true),contacts=canUseModule(actor,"contacts"),inbox=canUseModule(actor,"inbox");
  const shops=await foodShops(org);
  const shop=query.loja?shops.find(item=>item.id===query.loja):shops[0];
  if(query.loja&&!shop)notFound();
  const tab=query.guia&&Object.hasOwn(tabs,query.guia)?query.guia as keyof typeof tabs:"pedidos";
  const contact=contacts?query.contato?.slice(0,160):undefined;
  const href=(tabName:keyof typeof tabs,extra:Record<string,string>={})=>path+"?"+new URLSearchParams({loja:shop?.id??"",guia:tabName,...extra});
  const [catalog,orders,metrics,disputes,teamContacts]=await Promise.all([
    shop&&["cardapio","entrega"].includes(tab)?foodCatalog(shop.id,false):null,
    shop&&tab==="pedidos"?staffOrders(org,shop.id,contact):[],
    shop&&tab==="resultados"?foodMetrics(org,shop.id):null,
    shop&&shop.merchant&&tab==="ifood"?ifoodDisputes(org,shop.id):[],
    shop&&query.pedido&&contacts ? (async()=>{
      const {getSql}=await import("@/lib/db");
      return getSql()<{id:string;name:string}[]>`select id,name from contact where organization_id=${org} and archived_at is null order by name,id limit 100`;
    })():[],
  ]);
  const selected=orders.find(order=>order.id===query.pedido);
  const reasons=selected?.source==="ifood"&&write&&nextFoodStates(selected).includes("cancelled")&&shop
    ? await ifoodReasons(org,shop.id,selected.id).catch(()=>[]) : [];
  const chosen=catalog?.menu.find(item=>item.id===query.produto);
  const date=shop?new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:shop.timezone}):initialDate;
  const action=(op:string)=>manageFood.bind(null,shop?.id??"",op);
  const shown=orders.filter(item=>!query.estado||item.state===query.estado);
  return <BusinessWorkspace>
    <PageHeader businessModule icon={Utensils} title="Cardápio e Pedidos" description={shop?shop.name:"Configure seu canal próprio de pedidos."}
      actions={shop?<Link className={actionLink} href={"/cardapio/"+shop.slug} target="_blank" rel="noopener noreferrer">Ver cardápio <ExternalLink size={15}/></Link>:null}/>
    {shops.length>0&&<div className="flex min-w-0 flex-wrap items-center gap-2 rounded-xl border bg-card p-3" aria-label="Lojas">
      {shops.map(item=><Link key={item.id} href={path+"?"+new URLSearchParams({loja:item.id,...(contact?{contato:contact}:{})})} className={buttonVariants({variant:item.id===shop?.id?"default":"outline",size:"sm",className:"h-auto min-h-9 max-w-full whitespace-normal break-all text-left"})}
        aria-current={item.id===shop?.id?"page":undefined}>{item.name}</Link>)}
      {write&&<details className="rounded-xl border bg-card px-3 py-2"><summary className="cursor-pointer text-sm font-semibold">Adicionar loja</summary>
        <div className="mt-3"><NewShop/></div></details>}
    </div>}
    {!shop&&<ScheduleBlock title="Primeira loja">{write?<NewShop/>:<p className={muted}>Nenhuma loja cadastrada.</p>}</ScheduleBlock>}
    {shop&&<>
      <BusinessNavigation label="Seções de Cardápio e Pedidos">
        {Object.entries(tabs).map(([key,label])=><Link key={key}
          href={href(key as keyof typeof tabs)} aria-current={key===tab?"page":undefined}>{label}</Link>)}
      </BusinessNavigation>
      {tab==="pedidos"&&<>
        <RefreshFoodOrder/>
        <BusinessSummary>
          {[{label:"Novos",value:orders.filter(o=>o.state==="new").length,icon:ShoppingBag},
            {label:"Em preparo",value:orders.filter(o=>o.state==="preparing").length,icon:Clock3},
            {label:"Prontos",value:orders.filter(o=>o.state==="ready").length,icon:PackageCheck}].map(({label,value,icon:Icon})=>
              <BusinessMetric key={label} label={label} value={value} icon={Icon} attention={label === "Novos" && value > 0}/>)}
        </BusinessSummary>
        <div className={"grid items-start gap-4 " + (selected ? "xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]" : "")}>
          <ScheduleBlock title={contact?"Pedidos do contato":"Fila da cozinha"}>
            <div className="flex flex-wrap items-center gap-2">
              <span className={badge}>{shop.paused?"Pedidos pausados":shop.published?"Cardápio publicado":"Cardápio em rascunho"}</span>
              {write&&<ActionForm action={action("pause")} label={shop.paused?"Retomar pedidos":"Pausar novos pedidos"} secondary>
                <input type="hidden" name="pause" value={shop.paused?"no":"yes"}/>
              </ActionForm>}
            </div>
            <form action={path} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="loja" value={shop.id}/>{contact&&<input type="hidden" name="contato" value={contact}/>}
              <ScheduleLabel title="Situação do pedido"><select name="estado" className={field} defaultValue={query.estado??""}><option value="">Todas as situações</option>
                {Object.entries(foodStates).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></ScheduleLabel>
              <button className={actionLink}>Filtrar</button>
            </form>
            {shown.length?<ul className="divide-y">{shown.map(o=><li key={o.id}><Link href={href("pedidos",{pedido:o.id,...(contact?{contato:contact}:{})})} className="flex flex-wrap justify-between gap-2 py-3 hover:text-brand-text">
              <span><strong>#{o.number} · {o.buyer}</strong><small className={"block "+muted}>{foodSources[o.source]} · {foodKinds[o.fulfillment]}{o.scheduled?" · "+date.format(new Date(o.scheduled)):""}</small></span>
              <span className={badge}>{foodStates[o.state]}</span></Link></li>)}</ul>:<p className={muted}>Nenhum pedido nessa situação.</p>}
          </ScheduleBlock>
          {selected&&<ScheduleBlock title={"Pedido #"+selected.number}>
            <div className="flex flex-wrap gap-2"><span className={badge}>{foodStates[selected.state]}</span><span className={badge}>{foodSources[selected.source]}</span><span className={badge}>{payStates[selected.payState as keyof typeof payStates]}</span></div>
            <p className={muted}>{selected.buyer} · {foodKinds[selected.fulfillment]} · {date.format(new Date(selected.estimate))}</p>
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
              {inbox&&selected.conversation&&<Link className={actionLink} href={"/inbox?conversation="+encodeURIComponent(selected.conversation)}>Abrir conversa</Link>}
              {selected.source!=="ifood"&&<Link className={actionLink} href={"/cardapio/"+shop.slug+"/pedido/"+selected.id} target="_blank" rel="noopener noreferrer">Acompanhamento público</Link>}
              {finance&&selected.paymentUrl&&<a className={actionLink} href={selected.paymentUrl} target="_blank" rel="noopener noreferrer">Ver cobrança Pix</a>}
            </div>
            {write&&<>
              {selected.payment==="onsite"&&selected.payState==="onsite"&&!["awaiting","cancelled"].includes(selected.state)&&
                <ActionForm action={action("receipt")} label="Confirmar pagamento recebido"><input type="hidden" name="order" value={selected.id}/></ActionForm>}
              {selected.payState==="review"&&<p role="status" className="rounded-xl border bg-muted p-3 text-sm">Confira o recebimento ou o estorno no Asaas antes de encerrar a conciliação.</p>}
              {selected.command&&<p className={muted}>Enviado ao iFood. Aguardando confirmação da plataforma.</p>}
              {selected.source==="ifood"&&selected.state==="new"&&<ActionForm action={action("ifoodCommand")} label="Confirmar no iFood">
                <input type="hidden" name="order" value={selected.id}/><input type="hidden" name="next" value="confirm"/>
              </ActionForm>}
              <div className="flex flex-wrap items-start gap-2">
                {nextFoodStates(selected).map(next=>selected.source==="ifood"&&next==="cancelled"&&!reasons.length?null:
                  <ActionForm key={next} action={action(selected.source==="ifood"?"ifoodCommand":"transition")} label={changeLabel[next]??foodStates[next]} secondary={next==="cancelled"}>
                    <input type="hidden" name="order" value={selected.id}/><input type="hidden" name="next" value={next}/>
                    {selected.source==="ifood"&&next==="cancelled"&&<ScheduleLabel title="Motivo do cancelamento"><select className={field} name="reason" required defaultValue=""><option value="">Selecione</option>{reasons.map(reason=><option key={reason.code} value={reason.code}>{reason.label}</option>)}</select></ScheduleLabel>}
                  </ActionForm>)}
              </div>
              {teamContacts.length>0&&selected.source!=="ifood"&&<details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-semibold">Vincular ao contato</summary>
                <div className="mt-2"><ActionForm action={action("link")} label="Vincular contato" secondary>
                  <input type="hidden" name="order" value={selected.id}/>
                  <ScheduleLabel title="Contato do CRM"><select name="contact" className={field} required defaultValue={selected.contact??""}><option value="">Selecione</option>
                    {teamContacts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></ScheduleLabel>
                </ActionForm></div>
              </details>}
            </>}
          </ScheduleBlock>}
        </div>
      </>}
      {tab==="cardapio"&&catalog&&<div className="grid items-start gap-4 lg:grid-cols-2">
        <ScheduleBlock title="Itens do cardápio">
          {!catalog.menu.length&&<p className={muted}>Nenhum item cadastrado.</p>}
          <ul className="divide-y">{catalog.menu.map(item=><li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <Link className="font-semibold text-brand-text hover:underline" href={href("cardapio",{produto:item.id})}>{item.name}</Link>
            <span className={muted}>{item.category} · {moneyFood(item.price)}</span>
            {item.available && actor.role === "owner" && uazEnabled() && <Link className={actionLink}
              href={"/settings/modules/uazapi/catalog?"+new URLSearchParams({produto:item.id})}>Publicar no WhatsApp</Link>}
            {write?<ActionForm action={action("availability")} label={item.available?"Marcar esgotado":"Repor item"} secondary>
              <input type="hidden" name="product" value={item.id}/><input type="hidden" name="available" value={item.available?"no":"yes"}/>
            </ActionForm>:<span className={badge}>{item.available?"Disponível":"Esgotado"}</span>}
          </li>)}</ul>
        </ScheduleBlock>
        {write&&<ScheduleBlock title={chosen?"Editar "+chosen.name:"Novo item"}>
          {chosen&&<Link className={actionLink} href={href("cardapio")}><Plus size={15}/>Novo item</Link>}
          <ActionForm key={chosen?.id??"new"} action={action("product")} label={chosen?"Salvar item":"Cadastrar item"}><ProductInputs item={chosen}/></ActionForm>
        </ScheduleBlock>}
      </div>}
      {tab==="entrega"&&catalog&&<div className="grid items-start gap-4 lg:grid-cols-2">
        <ScheduleBlock title="Áreas cadastradas">
          {catalog.delivery.length?catalog.delivery.map(zone=><details className="rounded-xl border p-3" key={zone.id}>
            <summary className="cursor-pointer font-semibold">{zone.name} · {moneyFood(zone.fee)}{!zone.active?" · Inativa":""}</summary>
            {write&&<div className="mt-2"><ActionForm action={action("zone")} label="Salvar área" secondary><ZoneInputs zone={zone}/></ActionForm></div>}
          </details>):<p className={muted}>Cadastre uma faixa de CEP para habilitar entregas.</p>}
        </ScheduleBlock>
        {write&&<ScheduleBlock title="Nova área de entrega"><ActionForm action={action("zone")} label="Cadastrar área"><ZoneInputs/></ActionForm></ScheduleBlock>}
      </div>}
      {tab==="loja"&&<ScheduleBlock title="Canal próprio">
        <p className={muted}>Endereço do cardápio <Link href={"/cardapio/"+shop.slug} className="text-brand-text underline">/cardapio/{shop.slug}</Link></p>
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
            <ActionForm action={action("ifoodPoll")} label="Consultar pedidos agora" secondary/>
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
