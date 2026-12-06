import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { configureIFood, ifoodCommand, pollIFood } from "@/server/food/ifood";
import { staffOrders } from "@/server/food/service";

async function main(){
  assert.match(new URL(process.env.DATABASE_URL??"").pathname,/^\/wordpane_food_qa$/);
  const sql=getSql(),org="ifood-mock-"+randomUUID(),merchant=randomUUID(),external=randomUUID();
  const place={id:randomUUID(),merchantId:merchant,orderId:external,code:"PLC",fullCode:"PLACED",createdAt:new Date().toISOString()};
  let events=[place,place];
  const acknowledgements:string[]=[];
  const calls:string[]=[];
  const nativeFetch=globalThis.fetch;
  globalThis.fetch=async (url,init)=>{
    const {hostname,pathname}=new URL(String(url));
    assert.equal(hostname,"merchant-api.ifood.com.br");
    calls.push(pathname);
    if(pathname.endsWith("oauth/token")) return Response.json({accessToken:"fictitious",expiresIn:60});
    assert.equal(new Headers(init?.headers).get("authorization"),"Bearer fictitious");
    if(pathname===("/merchant/v1.0/merchants/"+merchant))return Response.json({id:merchant});
    if(pathname.endsWith("events:polling"))return Response.json(events);
    if(pathname.endsWith("acknowledgment")){
      acknowledgements.push(...(JSON.parse(String(init?.body)) as {id:string}[]).map(event=>event.id));
      return Response.json({});
    }
    if(pathname.endsWith("/"+external))return Response.json({
      id:external,merchant:{id:merchant},createdAt:place.createdAt,orderType:"DELIVERY",customer:{name:"Cliente fictício"},
      delivery:{deliveredBy:"MERCHANT",deliveryAddress:{formattedAddress:"Rua de teste"}},
      items:[{name:"Lanche",quantity:1,unitPrice:20,options:[{name:"Queijo",quantity:1}]}],
      total:{subTotal:20,deliveryFee:7,orderAmount:27},payments:{methods:[{method:"PIX",prepaid:true}]},
    });
    if(pathname.endsWith("/confirm")||pathname.endsWith("/startPreparation"))return Response.json({});
    throw Error("Rota simulada inesperada");
  };
  process.env.IFOOD_FOOD_ENABLED="1";
  try{
    await sql`insert into organization(id,name) values(${org},'Loja iFood de teste')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'food')`;
    const [shop]=await sql<{id:string}[]>`insert into food_shop(organization_id,slug,name) values(${org},${org},'Teste') returning id`;
    assert.ok(shop);
    await configureIFood(org,shop.id,merchant,{clientId:"id-ficticio",clientSecret:"segredo-ficticio"});
    await pollIFood();
    const orders=await staffOrders(org,shop.id);
    assert.equal(orders.length,1);
    const order=orders[0];
    assert.ok(order);
    assert.equal(order.total,2700);
    assert.equal(order.state,"new");
    assert.deepEqual(order.lines[0]?.extras,["1× Queijo"]);
    assert.ok(acknowledgements.includes(place.id));
    await ifoodCommand(org,shop.id,order.id,"confirm");
    assert.ok(calls.some(path=>path.endsWith("/confirm")));
    await assert.rejects(ifoodCommand(org,shop.id,order.id,"confirm"),/confirmação/);
    const next={...place,id:randomUUID(),createdAt:new Date().toISOString(),code:"CFM",fullCode:"CONFIRMED"};
    events=[next];
    await sql`update food_shop set ifood_synced_at=null where id=${shop.id}`;
    await pollIFood();
    assert.equal((await staffOrders(org,shop.id))[0]?.command,null);
    assert.ok(acknowledgements.includes(next.id));
    console.log("iFood simulado: autenticação, deduplicação, adicional, comando e confirmação por evento validados.");
  }finally{
    globalThis.fetch=nativeFetch;
    await sql`delete from organization where id=${org}`;
    await sql.end();
  }
}
void main();
