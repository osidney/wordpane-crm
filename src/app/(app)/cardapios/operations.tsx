import Link from "next/link";
import { Bike, Megaphone, TicketPercent, Trophy } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { BusinessSection } from "@/components/ui/business-workspace";
import { RecordStatus } from "@/components/ui/record-status";
import { MaskedInput } from "@/components/ui/masked-input";
import { ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/fields";
import { moneyFood } from "@/lib/food";
import { foodCoupons, foodLabels, type Rider } from "@/server/food/operations";
import type { Shop,Order } from "@/server/food/service";
import { audiences,type foodCampaignConnections } from "@/server/food/campaigns";
import { createFoodCampaign,manageFood } from "./actions";
import { CouponValue } from "./shop-controls";

const muted="text-sm text-text-2";
const columns="grid gap-3 sm:grid-cols-2";
const title="flex items-center gap-2 [&>svg]:text-brand-text";
const check="flex items-start gap-2 text-sm [&>input]:mt-1";
const moneyDate=(tz:string)=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeZone:tz});

function RiderFields({rider}:{rider?:Rider}){
  return <>
    {rider&&<input name="rider" type="hidden" value={rider.id}/>}
    <ScheduleLabel title="Nome do entregador"><input className={field} required minLength={2} maxLength={100} name="name" defaultValue={rider?.name}/></ScheduleLabel>
    <ScheduleLabel title="Celular com DDD"><MaskedInput mask="phone" className={field} inputMode="tel" name="phone" defaultValue={rider?.phone}/></ScheduleLabel>
    <label className={check}><input type="checkbox" name="active" defaultChecked={rider?.active??true}/>Disponível para novas entregas</label>
  </>;
}

export function Riders({riders,shop,write}:{riders:Rider[];shop:string;write:boolean}){
  const save=manageFood.bind(null,shop,"rider");
  return <>
    <BusinessSection id="entregadores" title={<span className={title}><Bike size={18}/>Entregadores</span>}>
      <p className={muted}>Selecione o responsável nos detalhes de cada pedido antes de despachar. Entregas do iFood seguem na plataforma.</p>
      {!riders.length&&<p className={muted}>Nenhum entregador cadastrado nesta loja.</p>}
      {riders.map(rider=><details className="rounded-xl border p-3" key={rider.id}>
        <summary className="cursor-pointer text-sm font-semibold">
          {rider.name} · {rider.jobs} em andamento
          <span className="ml-2"><RecordStatus tone={rider.active?"active":"neutral"}>{rider.active?"Disponível":"Inativo"}</RecordStatus></span>
        </summary>
        {rider.phone&&<a className="my-2 inline-block text-sm text-brand-text underline" href={"tel:+55"+rider.phone}>{rider.phone}</a>}
        {write&&<div className="mt-2"><ActionForm action={save} label="Salvar entregador" secondary><RiderFields rider={rider}/></ActionForm></div>}
      </details>)}
    </BusinessSection>
    {write&&<BusinessSection title="Novo entregador"><ActionForm action={save} label="Cadastrar entregador"><RiderFields/></ActionForm></BusinessSection>}
  </>;
}

export function DeliveryStaff({order,riders,assigned,write}:{order:Order;riders:Rider[];assigned?:{id:string;name:string};write:boolean}){
  if(order.fulfillment!=="delivery")return null;
  if(order.owner==="ifood")return <p className={muted}>Entrega gerenciada pelo iFood.</p>;
  if(!write||!["new","preparing","ready"].includes(order.state))
    return assigned?<p className={muted}>Entregador · {assigned.name}</p>:null;
  const available=riders.filter(r=>r.active||r.id===assigned?.id);
  return <div className="grid gap-2 rounded-xl border bg-subtle p-3">
    {available.length>0&&<ActionForm key={assigned?.id??"none"} action={manageFood.bind(null,order.shop,"assign")} label="Salvar atribuição" secondary>
      <input type="hidden" name="order" value={order.id}/>
      <input type="hidden" name="previous" value={assigned?.id??""}/>
      <ScheduleLabel title="Responsável pela entrega">
        <select className={field} name="rider" defaultValue={assigned?.id??""}>
          <option value="">Sem entregador</option>
          {available.map(r=><option value={r.id} key={r.id}>{r.name} · {r.active?r.jobs+" em andamento":"Inativo"}</option>)}
        </select>
      </ScheduleLabel>
    </ActionForm>}
    <Link className="w-fit text-xs font-semibold text-brand-text hover:underline" href={"/cardapios?loja="+order.shop+"&guia=entrega#entregadores"}>Gerenciar entregadores</Link>
  </div>;
}

export async function Promotions({shop,write,contacts,recovery,agent,connections}:{connections:Awaited<ReturnType<typeof foodCampaignConnections>>;shop:Shop;write:boolean;contacts:boolean;recovery:boolean;agent:boolean}){
  const [coupons,labels]=await Promise.all([foodCoupons(shop.org,shop.id),contacts?foodLabels(shop.org):[]]);
  const action=(op:string)=>manageFood.bind(null,shop.id,op);
  const date=moneyDate(shop.timezone);
  return <div className="grid items-start gap-4 xl:grid-cols-2">
    <div className="grid gap-4">
      <BusinessSection title={<span className={title}><TicketPercent size={18}/>Cupons da loja</span>}>
        {!coupons.length&&<p className={muted}>Nenhum cupom criado nesta loja.</p>}
        {coupons.map(c=><div className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-b-0" key={c.id}>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <strong className="text-sm">{c.code}</strong>
              <RecordStatus tone={!c.expired&&c.active?"active":"neutral"}>{c.expired?"Vencido":c.active?"Ativo":"Pausado"}</RecordStatus>
            </div>
            <p className="mt-1 text-sm">{c.kind==="delivery"?"Entrega grátis":(c.kind==="percent"?c.value+"%":moneyFood(c.value))+" de desconto"}</p>
            <p className="text-xs text-text-2">{c.minimum?"A partir de "+moneyFood(c.minimum):"Sem valor mínimo"} · {c.expires?"Até "+date.format(new Date(Date.parse(c.expires)-1)):"Sem vencimento"}</p>
          </div>
          {write&&!c.expired&&<ActionForm action={action("toggleCoupon")} label={c.active?"Pausar":"Reativar"} secondary>
            <input type="hidden" name="coupon" value={c.id}/><input type="hidden" name="active" value={c.active?"no":"yes"}/>
          </ActionForm>}
        </div>)}
      </BusinessSection>
      {write&&<BusinessSection title="Novo cupom">
        <ActionForm action={action("coupon")} label="Criar cupom">
          <div className={columns}>
            <ScheduleLabel title="Código"><input name="code" required className={field} pattern="[a-zA-Z0-9_\-]{3,30}" minLength={3} maxLength={30} placeholder="BEMVINDO10"/></ScheduleLabel>
            <CouponValue/>
            <ScheduleLabel title="Pedido mínimo (R$)"><input name="minimum" inputMode="decimal" required className={field} defaultValue="0,00"/></ScheduleLabel>
            <ScheduleLabel title="Válido até"><input type="date" name="expires" className={field}/></ScheduleLabel>
          </div>
          <p className={muted}>Use de 3 a 30 letras sem acentos, números, hífen ou sublinhado. Deixe a data em branco para criar um cupom sem vencimento.</p>
        </ActionForm>
      </BusinessSection>}
    </div>
    <div className="grid gap-4">
      <BusinessSection title={<span className={title}><Trophy size={18}/>Fidelidade e cashback</span>}>
        <p className={muted}>Cada 100 pontos valem R$ 1 em crédito. O cashback soma outro crédito em reais. Use zero para desativar cada benefício.</p>
        {write?<ActionForm action={action("loyalty")} label="Salvar benefícios">
          <div className={columns}>
            <ScheduleLabel title="Pontos por R$ 1"><input name="loyalty" type="number" required min="0" max="100" className={field} defaultValue={shop.loyalty??0}/></ScheduleLabel>
            <ScheduleLabel title="Cashback (%)"><input name="cashback" type="number" required min="0" max="30" className={field} defaultValue={shop.cashback??0}/></ScheduleLabel>
          </div>
        </ActionForm>:<p className={muted}>{shop.loyalty??0} pontos por real · {shop.cashback??0}% de cashback</p>}
      </BusinessSection>
      {connections&&<BusinessSection title="Campanhas de WhatsApp">
        {!shop.published?<p className={muted}>Publique o cardápio para incluir seu link nas campanhas.</p>:
          !connections.length?<p className={muted}>Conecte um número em Campanhas para criar rascunhos.</p>:
          <ActionForm action={createFoodCampaign.bind(null,shop.id)} label="Criar rascunho e revisar">
            <ScheduleLabel title="Público desta loja">
              <select className={field} name="kind" required>
                {Object.entries(audiences).map(([key,label])=><option value={key} key={key}>{label}</option>)}
              </select>
            </ScheduleLabel>
            <ScheduleLabel title="Conexão de envio">
              <select className={field} name="sender" required>
                {connections.map(c=><option key={c.id} value={c.id}>{c.name} · {c.provider}</option>)}
              </select>
            </ScheduleLabel>
            <p className={muted}>Somente clientes com pedido pago e concluído no canal próprio e autorização para receber campanhas. Confira o público e a mensagem em Campanhas. Na Meta, escolha um modelo aprovado. O rascunho não envia mensagens.</p>
          </ActionForm>}
      </BusinessSection>}
      {(contacts||recovery||agent)&&<BusinessSection title={<span className={title}><Megaphone size={18}/>Automações</span>}>
        <ActionForm action={action("automation")} label="Salvar automações">
          {contacts&&<ScheduleLabel title="Etiqueta ao concluir o pedido">
            <select className={field} name="label" defaultValue={shop.foodTag??""}>
              <option value="">Não aplicar etiqueta</option>
              {labels.map(l=><option value={l.id} key={l.id}>{l.name}</option>)}
            </select>
          </ScheduleLabel>}
          {recovery&&<>
            <label className={check}><input type="checkbox" name="recover" defaultChecked={shop.recover}/>Lembrar o cliente sobre a sacola aberta</label>
            <p className={muted}>O CRM pode enviar um lembrete após 30 minutos sem pedido, entre 9h e 20h, no máximo uma vez ao dia. Requer Campanhas ativo, autorização do cliente e conversa recente no WhatsApp com o link da sacola.</p>
          </>}
          {agent&&<>
            <label className={check}><input type="checkbox" name="aiOrders" defaultChecked={shop.aiOrders}/>Permitir que a IA monte sacolas na conversa</label>
            <p className={muted}>O agente consulta o cardápio e monta a sacola. O cliente confere os dados e finaliza pelo link.</p>
          </>}
        </ActionForm>
      </BusinessSection>}
    </div>
  </div>;
}
