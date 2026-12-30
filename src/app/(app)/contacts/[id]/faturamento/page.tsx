import { getSql } from "@/lib/db";
import { moneyFood,payStates } from "@/lib/food";
import { verticalActive } from "@/server/verticals/access";
import { ArrowLeft, ReceiptText } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { canReadContact } from "@/server/access/scope";
import { config, binding } from "@/server/clientfence/service";
import Link from "next/link";
import { notFound } from "next/navigation";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { checkContact, readProfile } from "@/server/asaas/profile";
import { asaasEnabled } from "@/server/asaas/access";
import { BillingError } from "@/server/asaas/client";
import { ProfileForm } from "@/components/asaas/profile-form";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getSessionOrNull();
  if (!asaasEnabled() || !session || !canUseModule(session, "finance")) notFound();
  const { id } = await params;
  if (!await canReadContact(session, id)) notFound();
  try {
    await checkContact(session.organizationId, id);
  } catch (err) {
    if (err instanceof BillingError) notFound();
    throw err;
  }
  const orders=canUseModule(session,"food")&&await verticalActive(session.organizationId,"food")
    ? await getSql()<{id:string;shop:string;store:string;number:string;total:number;payment:keyof typeof payStates;method:string}[]>`
      select o.id,o.shop_id shop,s.name store,o.number::text,o.total,o.payment_state payment,o.pay_method method
      from food_order o join food_shop s on s.id=o.shop_id and s.organization_id=o.organization_id
      where o.organization_id=${session.organizationId} and o.contact_id=${id}
      order by o.created_at desc limit 10`: [];
  const portal = await config(session.organizationId);
  const linkedPortal = Boolean(
    portal?.enabled &&
      (await binding(session.organizationId, id, portal.baseUrl))
  );
  return (
    <div className="h-full overflow-auto p-4 sm:p-6">
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader
          variant="featured"
          icon={ReceiptText}
          title="Dados de faturamento"
          actions={<Link href="/contacts" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft size={15} aria-hidden /> Voltar aos contatos
          </Link>}
        />
        {orders.length>0&&<section className="rounded-2xl border bg-card p-4">
          <h2 className="mb-1 font-bold">Pagamentos do cardápio</h2>
          <p className="mb-3 text-sm text-text-2">Últimos pedidos vinculados ao contato. Abra o pedido para conferir a cobrança original.</p>
          {orders.map(o=><Link key={o.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-3 text-sm hover:text-brand-text"
            href={"/cardapios?guia=pedidos&loja="+o.shop+"&pedido="+o.id}>
            <span><b>{o.store} · #{o.number}</b><br/>{o.method==="card"?"Cartão":o.method==="pix"?"Pix":o.method==="ifood"?"iFood":"Na loja ou entrega"}</span>
            <span className="text-right"><b>{moneyFood(o.total)}</b><br/>{payStates[o.payment]}</span>
          </Link>)}
        </section>}
        <ProfileForm
          linkedPortal={linkedPortal}
          contactId={id}
          initial={await readProfile(session.organizationId, id)}
        />
      </div>
    </div>
  );
}
