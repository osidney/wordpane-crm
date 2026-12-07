import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { chromium } from "playwright";

const base="http://127.0.0.1:3220";
const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const out=process.env.LOCAL_FOOD_OUTPUT;
const slug="bistro-demonstracao";
const stamp=Date.now();
const buyer="Cliente de demonstração "+stamp;
const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
const sql=query=>execFileSync("docker",["exec","wordpane-crm-local-postgres-1","psql","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","wordpane","-c",query],{encoding:"utf8"}).trim();
const browser=await chromium.launch(process.env.LOCAL_TEST_CHROME?{executablePath:process.env.LOCAL_TEST_CHROME}:{});

try {
  if(out)mkdirSync(out,{recursive:true});
  const team=await browser.newContext({viewport:{width:1440,height:950}});
  assert.equal((await team.request.get(base+"/api/health").then(r=>r.json())).version,version);
  const signed=await team.request.post(base+"/api/auth/sign-in/email",{headers:{origin:base},
    data:{email:process.env.LOCAL_ADMIN_EMAIL,password:process.env.LOCAL_ADMIN_PASSWORD}});
  assert.equal(signed.status(),200);
  const staff=await team.newPage();
  staff.setDefaultTimeout(20000);
  await staff.goto(base+"/settings/modules/food");
  await staff.getByRole("heading",{name:"Cardápio e Pedidos",exact:true}).waitFor();
  const enable=staff.getByRole("button",{name:"Ativar módulo",exact:true});
  if(await enable.isVisible())await enable.click();
  await staff.getByRole("link",{name:"Acessar Cardápio e Pedidos",exact:true}).waitFor();
  const org=sql("select id from organization order by created_at limit 1");
  sql(`insert into food_shop(organization_id,slug,name,description,pickup_address,published,capacity,pix_environment)
    values(${quote(org)},${quote(slug)},'Bistrô do Bairro','Hambúrgueres artesanais, acompanhamentos e pedidos para retirar ou receber.','Rua do Bairro, 120',true,60,'production')
    on conflict(slug) do nothing`);
  const shop=sql(`select id from food_shop where organization_id=${quote(org)} and slug=${quote(slug)}`);
  assert.ok(shop);
  const recipe={sizes:[{id:"individual",name:"Individual",cents:0},{id:"duplo",name:"Duplo",cents:600}],
    groups:[{id:"extras",name:"Adicionais",min:0,max:2,options:[{id:"cheddar",name:"Cheddar",cents:350},{id:"bacon",name:"Bacon",cents:450}]}]};
  for(const item of [
    {name:"Clássico do Bistrô",category:"Hambúrgueres",description:"Pão tostado, hambúrguer artesanal, queijo e molho da casa.",price:2990,recipe},
    {name:"Frango crocante",category:"Hambúrgueres",description:"Frango empanado, alface, picles e maionese de ervas.",price:2790},
    {name:"Batatas da casa",category:"Acompanhamentos",description:"Batatas rústicas com páprica e sal de ervas.",price:1590},
    {name:"Chá gelado de limão",category:"Bebidas",description:"Chá da casa com limão, servido gelado.",price:850},
  ]){
    sql(`insert into food_product(organization_id,shop_id,name,category,description,price,recipe)
      select ${quote(org)},${quote(shop)},${quote(item.name)},${quote(item.category)},${quote(item.description)},${item.price},
        ${quote(JSON.stringify(item.recipe??{sizes:[],groups:[]}))}::jsonb
      where not exists(select 1 from food_product where shop_id=${quote(shop)} and name=${quote(item.name)})`);
  }
  sql(`insert into food_zone(organization_id,shop_id,name,cep_from,cep_through,fee)
    select ${quote(org)},${quote(shop)},'Centro',1000000,1999999,690
    where not exists(select 1 from food_zone where shop_id=${quote(shop)})`);
  const customer=await browser.newContext({viewport:{width:390,height:844}});
  const page=await customer.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(base+"/cardapio/"+slug);
  await page.getByRole("heading",{name:"Bistrô do Bairro",exact:true}).waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  if(out)await page.screenshot({path:out+"/cardapio-celular.png",fullPage:true});
  await page.getByRole("button",{name:"Adicionar Clássico do Bistrô",exact:true}).click();
  await page.getByRole("dialog").locator('select[name="size"]').selectOption("duplo");
  await page.getByText(/Cheddar/).click();
  await page.getByLabel("Observação do item",{exact:true}).fill("Sem cebola");
  await page.getByRole("button",{name:"Adicionar ao carrinho",exact:true}).click();
  await page.getByRole("button",{name:"Entrega",exact:true}).click();
  await page.getByLabel("Nome",{exact:true}).fill(buyer);
  await page.getByLabel("WhatsApp",{exact:true}).fill("(11) 99999-0001");
  await page.getByLabel("CEP",{exact:true}).fill("01001-000");
  await page.getByLabel("Endereço com número",{exact:true}).fill("Rua de demonstração, 100");
  await page.getByLabel("CPF ou CNPJ para o Pix",{exact:true}).fill("11144477735");
  await page.getByRole("button",{name:"Revisar pedido",exact:true}).click();
  await page.getByText(/R\$\s*46,30/).waitFor();
  await page.getByRole("button",{name:"Confirmar pedido",exact:true}).click();
  await page.waitForURL(url=>url.pathname.includes("/pedido/"));
  const id=page.url().split("/").at(-1);
  assert.ok(id);
  await page.getByText(/Aguardando Pix/).waitFor();
  await page.getByRole("button",{name:"Gerar ou consultar Pix",exact:true}).click();
  await page.getByRole("img",{name:"QR Code Pix"}).waitFor();
  const provider=sql(`select provider_payment from food_order where id=${quote(id)}`);
  assert.match(provider,/^pay_local_/);
  if(out)await page.screenshot({path:out+"/pix-simulado.png",fullPage:true});
  const simulator="http://127.0.0.1:3221";
  for(let i=0;i<2;i++){
    const paid=await customer.request.post(simulator+"/i/"+encodeURIComponent(provider)+"/receber",{headers:{origin:simulator}});
    assert.equal(paid.status(),200);
  }
  await page.reload();
  await page.getByText("Pago",{exact:true}).waitFor();
  assert.equal(sql(`select count(*) from food_event where order_id=${quote(id)} and state='new'`),"1");
  await staff.goto(base+"/cardapios?loja="+shop+"&pedido="+id);
  await staff.getByRole("heading",{name:/Pedido #/}).waitFor();
  await staff.getByText(/Sem cebola/).waitFor();
  if(out)await staff.screenshot({path:out+"/cozinha.png",fullPage:true});
  for(const [button,next] of [["Iniciar preparo","Marcar como pronto"],["Marcar como pronto","Despachar"],["Despachar","Concluir pedido"]]){
    await staff.getByRole("button",{name:button,exact:true}).click();
    await staff.getByRole("button",{name:next,exact:true}).waitFor();
  }
  await staff.getByRole("button",{name:"Concluir pedido",exact:true}).click();
  await staff.getByRole("heading",{name:/Pedido #/}).locator("..").getByText("Concluído",{exact:true}).waitFor();
  await staff.goto(base+"/results");
  await staff.getByRole("heading",{name:/Cardápio e Pedidos · últimos 30 dias/}).waitFor();

  // Uma encomenda ventilada pelo mesmo checkout precisa conservar o horário.
  const first=sql(`select id from food_product where shop_id=${quote(shop)} and name='Batatas da casa'`);
  const tomorrow=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Sao_Paulo"}).format(new Date(Date.now()+86400000));
  const pickup={buyer:"Encomenda fictícia",phone:"51999990001",fulfillment:"pickup",payment:"onsite",scheduledAt:tomorrow+"T12:30",
    cart:[{product:first,qty:1,extras:{},note:""}],requestId:randomUUID()};
  const endpoint=base+"/api/cardapio/"+slug;
  const preview=await customer.request.post(endpoint,{data:{op:"quote",checkout:pickup}});
  assert.equal(preview.status(),200);
  const saved=await customer.request.post(endpoint,{data:{op:"checkout",checkout:pickup,expected:(await preview.json()).total}});
  assert.equal(saved.status(),201);
  const pickupId=(await saved.json()).id;
  assert.equal(sql(`select (scheduled_at at time zone 'America/Sao_Paulo')::text from food_order where id=${quote(pickupId)}`),tomorrow+" 12:30:00");
  console.log("Porta 3220: catálogo, checkout, entrega, Pix simulado, evento duplicado, cozinha, Resultados e encomenda agendada aprovados.");
} finally {await browser.close();}
