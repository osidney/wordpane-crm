import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { checkoutSchema } from "@/lib/food";
import { checkoutFood, foodCatalog, foodMetrics, publishedShop, staffOrders, transitionFood, receiveOnsite } from "@/server/food/service";
import { draftFoodCart, getFoodPrefill } from "@/server/food/cart";
import { saveFoodPix } from "@/server/food/payment";

async function main(){
  assert.match(new URL(process.env.DATABASE_URL??"").pathname,/^\/wordpane_food_qa$/);
  const sql=getSql(), org="food-"+randomUUID(),slug="food-"+randomUUID();
  try{
    await sql`insert into organization(id,name) values(${org},'Loja de teste')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'food')`;
    const [shop]=await sql<{id:string}[]>`insert into food_shop(organization_id,slug,name,published,capacity,pix_environment) values(${org},${slug},'Loja',true,1,'sandbox') returning id`;
    assert.ok(shop);
    const recipe={sizes:[{id:"grande",name:"Grande",cents:300}],groups:[{id:"extras",name:"Extras",min:1,max:1,options:[{id:"queijo",name:"Queijo",cents:400}]}]};
    const [product]=await sql<{id:string}[]>`insert into food_product(organization_id,shop_id,name,category,price,recipe)
      values(${org},${shop.id},'Lanche','Lanches',2000,${JSON.stringify(recipe)}::text::jsonb) returning id`;
    assert.ok(product);
    await sql`insert into food_zone(organization_id,shop_id,name,cep_from,cep_through,fee) values(${org},${shop.id},'Centro',1000000,1999999,600)`;
    assert.equal((await publishedShop(slug))?.id,shop.id);
    assert.equal((await foodCatalog(shop.id)).menu[0]?.recipe.groups[0]?.name,"Extras");
    const draft=checkoutSchema.parse({requestId:randomUUID(),buyer:"Teste",phone:"11999990000",fulfillment:"delivery",payment:"onsite",
      zip:"01001-000",address:"Rua de teste 10",cart:[{product:product.id,size:"grande",extras:{extras:["queijo"]},qty:2,note:"Sem cebola"}]});
    const total=2*(2000+300+400)+600;
    await assert.rejects(checkoutFood(slug,draft,total-1),/total mudou/);
    await assert.rejects(checkoutFood(slug,{...draft,zip:"99999999"},total),/CEP/);
    await assert.rejects(checkoutFood(slug,{...draft,cart:[{...draft.cart[0]!,extras:{extras:["queijo","queijo"]}}]},total),/escolhas/);
    const pair=await Promise.all([checkoutFood(slug,draft,total),checkoutFood(slug,draft,total)]);
    assert.equal(pair[0],pair[1]);
    const id=pair[0]!;
    await assert.rejects(checkoutFood(slug,{...draft,requestId:randomUUID()},total),/capacidade/);
    await assert.rejects(transitionFood("other",shop.id,id,"preparing","tester"),/indisponível/);
    assert.equal(await transitionFood(org,shop.id,id,"preparing","tester"),true);
    assert.equal(await transitionFood(org,shop.id,id,"preparing","tester"),false);
    await transitionFood(org,shop.id,id,"ready","tester");
    await transitionFood(org,shop.id,id,"dispatched","tester");
    await assert.rejects(transitionFood(org,shop.id,id,"completed","tester"),/pagamento/);
    await receiveOnsite(org,shop.id,id,"tester");
    await transitionFood(org,shop.id,id,"completed","tester");
    const buyerId=org+"-buyer", conversation=org+"-conversation";
    await sql`insert into contact(id,organization_id,wa_identity,name,phone) values(${buyerId},${org},${buyerId},'Comprador fictício','5511999990000')`;
    await sql`insert into conversation(id,organization_id,contact_id,channel) values(${conversation},${org},${buyerId},'whatsapp')`;
    const prefill=await draftFoodCart(org,shop.id,conversation,draft.cart);
    const cartId=new URL(prefill.url).searchParams.get("carrinho");
    assert.ok(cartId);
    assert.equal(prefill.requiresCustomerConfirmation,true);
    assert.deepEqual(await getFoodPrefill(shop.id,cartId),draft.cart);
    assert.equal((await staffOrders(org,shop.id)).length,1);
    const pix=await checkoutFood(slug,{...draft,prefill:cartId,requestId:randomUUID(),payment:"pix",document:"11144477735"},total);
    const current=()=>staffOrders(org,shop.id).then(items=>items.find(o=>o.id===pix));
    assert.equal((await current())?.state,"awaiting");
    assert.equal((await current())?.contact,buyerId);
    assert.equal((await current())?.source,"whatsapp");
    await sql`update food_order set was_pix_requested=true where id=${pix}`;
    const access={environment:"sandbox",key:"fake"} as const;
    const payment={id:"pay-mock",customer:"mock",status:"RECEIVED",value:total/100,externalReference:"food:"+pix,billingType:"PIX",dueDate:"2026-12-01"};
    assert.equal(await saveFoodPix("other","sandbox",payment.id,payment.externalReference,access,payment),false);
    assert.equal(await saveFoodPix(org,"sandbox",payment.id,payment.externalReference,access,{...payment,value:1}),false);
    assert.equal(await saveFoodPix(org,"sandbox",payment.id,payment.externalReference,access,payment),true);
    assert.equal((await current())?.state,"new");
    assert.equal((await current())?.payState,"paid");
    const totals=await foodMetrics(org);
    assert.equal(totals.summary.orders,2);
    assert.equal(totals.summary.revenue,total*2);
    assert.equal(totals.items[0]?.qty,4);
    await sql`delete from settings_module where organization_id=${org} and module='food'`;
    assert.equal(await publishedShop(slug),null);
    await assert.rejects(checkoutFood(slug,draft,total),/indisponível/);
    console.log("Cardápio: preço, adicionais, CEP, capacidade, idempotência, estados, Pix e isolamento validados.");
  }finally{
    await sql`delete from organization where id=${org}`;
    await sql.end();
  }
}
void main();
