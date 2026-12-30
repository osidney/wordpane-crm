import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { getSql } from "@/lib/db";
import { foodCampaignConnections, foodCampaignDraft } from "@/server/food/campaigns";
import { eligibleCarts } from "@/server/food/recovery";
import { foodShops } from "@/server/food/service";
import { saveCredentials } from "@/server/whatsapp/credentials";

// Run with an isolated local database only. No worker, sender, or payment client is invoked.
async function main(){
  const target=new URL(process.env.DATABASE_URL??"");
  assert.equal(target.hostname,"127.0.0.1");
  assert.equal(target.pathname,"/wordpane_food_qa");
  const org="food-campaigns-"+randomUUID(), id=randomUUID(), slug="qa-"+id;
  const actor={role:"owner",organizationId:org};
  const sql=getSql();
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>{throw new Error("Requisição externa durante o teste de campanhas.");};
  try{
    await sql`insert into organization(id,name) values(${org},'Teste de campanhas do cardápio')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'food')`;
    assert.equal(await foodCampaignConnections(actor),null);
    await sql`insert into settings_module(organization_id,module) values(${org},'campaigns')`;
    await saveCredentials({organizationId:org,wabaId:randomUUID(),phoneNumberId:randomUUID(),token:"qa-only-"+randomUUID()});
    assert.equal((await foodCampaignConnections(actor))?.[0]?.id,"meta");
    // Derive a timezone which is always within opening hours, independent of run time.
    const [zone]=await sql<{name:string}[]>`select name from pg_timezone_names
      where name like 'Etc/GMT%' and extract(hour from now() at time zone name)=13 limit 1`;
    assert.ok(zone);
    await sql`insert into food_shop(organization_id,id,slug,name,published,recover,timezone)
      values(${org},${id},${slug},'Loja teste',true,true,${zone.name})`;
    const [shop]=await foodShops(org);
    assert.ok(shop);
    const [today]=await sql<{birthday:number}[]>`select to_char(now() at time zone ${zone.name},'MMDD')::int birthday`;
    assert.ok(today);
    const contacts:string[]=[];
    const phone=(index:number)=>"55119990000"+String(index).padStart(2,"0");
    for(let i=0;i<7;i++){
      const cid=randomUUID();
      contacts.push(cid);
      await sql`insert into contact(id,organization_id,name,channel,wa_identity,phone,birthday_key)
        values(${cid},${org},'Comprador fictício','whatsapp',${phone(i)},${phone(i)},${i===0||i===3?today.birthday:null})`;
      await sql`insert into wa_marketing_permission(organization_id,phone,allowed,source)
        values(${org},${phone(i)},${i!==3},'Teste local')`;
    }
    async function order(index:number,days:number,source="web",state="completed"){
      await sql`insert into food_order(organization_id,shop_id,request_id,source,buyer_name,contact_id,
        fulfillment,pay_method,payment_state,state,lines,subtotal,delivery_fee,total,estimate_at,created_at)
        values(${org},${id},${randomUUID()},${source},'Comprador fictício',${contacts[index]!},'pickup','onsite',
          'paid',${state},'[]',2000,0,2000,now(),now()-${days}::int*interval '1 day')`;
    }
    await order(0,1);
    await order(1,60);
    await order(1,16);
    await order(2,45);
    await order(3,14); // Opt-out.
    await order(4,48,"ifood");
    await order(5,21,"web","cancelled");
    for(const [index,kind] of ["birthday","repeat","inactive"].entries()){
      const draft=await foodCampaignDraft(actor,shop,{sender:"meta",kind});
      const [saved]=await sql`select spec,state,due from wa_campaign where organization_id=${org} and id=${draft}`;
      assert.equal(saved?.state,"draft");
      assert.equal(saved?.due,null);
      assert.equal(saved?.spec.first.kind,"meta");
      assert.equal(saved?.spec.first.model,"");
      assert.deepEqual(saved?.spec.contactIds,[contacts[index]]);
    }
    assert.equal((await sql`select id from wa_campaign_job where organization_id=${org}`).length,0);
    console.log("Rascunhos de aniversário, recompra e reativação validados sem fila de envios.");

    const conversation=randomUUID(),cart=randomUUID(),message=randomUUID();
    const selected=async()=> (await eligibleCarts()).filter(row=>row.org===org).map(row=>row.id);
    await sql`insert into conversation(organization_id,id,contact_id,channel,last_inbound_at,last_message_at)
      values(${org},${conversation},${contacts[6]!},'whatsapp',now()-interval '90 minutes',now()-interval '45 minutes')`;
    await sql`insert into food_cart(organization_id,shop_id,id,conversation_id,items,mode,created_at,opened_at)
      values(${org},${id},${cart},${conversation},'[]','cart',now()-interval '60 minutes',now()-interval '40 minutes')`;
    assert.deepEqual(await selected(),[],"Sacola sem link enviado");
    // A historical row in this temporary organization represents a message already delivered.
    await sql`insert into message(organization_id,id,conversation_id,direction,type,text,status,created_at)
      values(${org},${message},${conversation},'out','text',${"http://127.0.0.1:3295/cardapio/"+slug+"?carrinho="+cart},'delivered',now()-interval '45 minutes')`;
    assert.deepEqual(await selected(),[cart],"Sacola aberta elegível");
    await sql`update food_cart set opened_at=now()-interval '10 minutes' where organization_id=${org} and id=${cart}`;
    assert.deepEqual(await selected(),[],"Janela de 30 minutos");
    await sql`update food_cart set opened_at=now()-interval '45 minutes' where organization_id=${org} and id=${cart}`;
    await sql`update wa_marketing_permission set allowed=false where organization_id=${org} and phone=${phone(6)}`;
    assert.deepEqual(await selected(),[],"Consentimento revogado");
    await sql`update wa_marketing_permission set allowed=true where organization_id=${org} and phone=${phone(6)}`;
    await sql`update food_shop set recover=false where organization_id=${org} and id=${id}`;
    assert.deepEqual(await selected(),[],"Recuperação desativada");
    await sql`update food_shop set recover=true where organization_id=${org} and id=${id}`;
    await sql`update food_cart set reminded_at=now() where organization_id=${org} and id=${cart}`;
    assert.deepEqual(await selected(),[],"Lembrete anterior");
    await sql`update food_cart set reminded_at=null where organization_id=${org} and id=${cart}`;
    assert.deepEqual(await selected(),[cart]);
    await order(6,0);
    assert.deepEqual(await selected(),[],"Compra posterior à criação da sacola");
    assert.equal((await sql`select id from message where organization_id=${org} and id<>${message}`).length,0);
    console.log("Elegibilidade da sacola, prazo, opt-out, pausa, lembrete anterior e compra posterior validados.");
  }finally{
    globalThis.fetch=originalFetch;
    try{
      await sql`delete from organization where id=${org}`;
      assert.equal((await sql`select id from organization where id=${org}`).length,0);
    }finally{ await sql.end(); }
  }
}
void main();
