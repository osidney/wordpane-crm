import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { encryptSecret } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { presets } from "@/lib/auth/crm-access";
import { discoverSubscriptions } from "@/server/asaas/discover-subscriptions";
import { importHistory, importInput, importSubscriptions, searchImportContacts } from "@/server/asaas/import-subscriptions";
import { financeLedger } from "@/server/asaas/finance";
import { dashboard } from "@/server/asaas/subscriptions";
import { asaasWebhook } from "@/server/asaas/webhook";

async function main() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  assert.equal(url.hostname, "127.0.0.1");
  assert.equal(url.pathname, "/qa_asaas_import");
  const sql = getSql();
  const org = randomUUID(), other = randomUUID(), userId = randomUUID();
  const session = { organizationId:org, userId, role:"owner" };
  const contact = randomUUID(), foreign = randomUUID();
  const key = randomUUID(), secret = encryptSecret(key);
  const document = "12345678909";
  const subscriptions = Array.from({length: 19}, (_,i) => ({
    id: "sub_" + i, customer:"cus_" + Math.floor(i/2), description: "Serviço " + i,
    value: 100, cycle: "MONTHLY", status:"ACTIVE", nextDueDate:"2027-01-30",
  }));
  const charges = subscriptions.map((s,i) => ({
    id:"pay_" + i, customer:s.customer, subscription:s.id, value:s.value,
    invoiceNumber:String(71000+i), dueDate:s.nextDueDate, status:"PENDING",
  }));
  const fetchOriginal = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input, init) => {
    const req = new URL(String(input));
    requests.push(init?.method ?? "GET");
    assert.equal(req.origin,"https://api-sandbox.asaas.com");
    const path = req.pathname.slice(3);
    const page = (data: unknown[]) => Response.json({hasMore:false,data});
    if (path === "/subscriptions") return page(subscriptions);
    if (path === "/payments") return page(charges);
    const id = path.split("/")[2];
    if (path.startsWith("/customers/"))
      return Response.json({id,name:"Pagador " + id,cpfCnpj:id==="cus_0" ? document : null});
    if (path.endsWith("/payments")) return page(charges.filter(c => c.subscription === id));
    const row = subscriptions.find(s => s.id===id);
    return row ? Response.json(row) : new Response(null,{status:404});
  };
  try {
    await sql`insert into organization(id,name) values(${org},'Loja QA'),(${other},'Outra loja QA')`;
    await sql`insert into "user"(id,name,email) values(${userId},'Operador QA',${userId+"@example.invalid"})`;
    await sql`insert into asaas_connection(id,organization_id,environment,api_key,webhook_token,active)
      values(${randomUUID()},${org},'sandbox',${sql.json(secret)},${sql.json(secret)},true)`;
    await sql`insert into contact(id,organization_id,name,wa_identity,phone,directory_profile) values
      (${contact},${org},'Empresa QA',${contact},'5511999991000',${sql.json(encryptSecret(JSON.stringify({cpfCnpj:document})))}),
      (${foreign},${other},'Empresa QA',${foreign},null,${sql.json(encryptSecret(JSON.stringify({cpfCnpj:document})))})`;
    const preview = await discoverSubscriptions(session, 0);
    assert.equal(preview.items.length,19);
    assert.equal(preview.items[0]?.match,"document");
    assert.equal(preview.items[1]?.contact?.id,contact);
    assert.ok(!JSON.stringify(preview).includes(document));
    assert.equal((await discoverSubscriptions(session,0,"071003")).items[0]?.id,"sub_3");
    assert.equal((await discoverSubscriptions(session,0,"9999")).items.length,0);
    assert.equal((await searchImportContacts(session,"Empresa")).length,1);
    assert.equal((await importHistory(session)).length,0);
    const items = preview.items.map(r => ({
      id:r.id,customer:r.customer,description:r.description,value:r.value,
      cycle:r.cycle,status:r.status,nextDueDate:r.nextDueDate,contactId:r.contact?.id ?? null,
    }));
    const input = importInput.parse({environment:"sandbox",items});
    assert.equal(importInput.safeParse({...input,items:[items[0],items[0]]}).success,false);
    assert.equal(importInput.safeParse({...input,items:[{...items[0],id:"12345"}]}).success,false);
    assert.equal(importInput.safeParse({...input,items:Array(101).fill(items[0])}).success,false);
    await assert.rejects(importSubscriptions(session,{...input,environment:"production"}),/ambiente/);
    const financeOnly = {...session,role:"agent",access:{memberId:randomUUID(),policy:presets.Financeiro!,confidential:false}};
    await assert.rejects(importSubscriptions(financeOnly,input),/contatos/);
    await assert.rejects(searchImportContacts(financeOnly,"Empresa"),/contatos/);
    await assert.rejects(discoverSubscriptions({...session,role:"agent"},0),/perfil/);
    const partial = await importSubscriptions(session,{...input,items:[
      {...input.items[0]!,value:99},{...input.items[1]!,contactId:foreign},input.items[2]!,
    ]});
    assert.deepEqual(partial.created,["sub_2"]);
    assert.equal(partial.failed.length,2);
    const batches = await Promise.all([importSubscriptions(session,input),importSubscriptions(session,input)]);
    assert.equal(batches.flatMap(r=>r.created).length,18);
    assert.equal(batches.flatMap(r=>r.existing).length,20);
    assert.ok((await discoverSubscriptions(session,0)).items.every(r=>r.linked));
    const report = await importHistory(session);
    assert.equal(report.length,3);
    assert.equal(report[0]?.actor,"Operador QA");
    assert.equal((await importHistory({...session,organizationId:other})).length,0);
    const view = await dashboard(session);
    assert.equal(view.metrics.active,19);
    assert.equal(view.metrics.mrr,190000);
    assert.equal(view.rows.filter(r=>r.contactId===contact).length,2);
    assert.ok(view.rows.every(r=>r.imported));
    assert.ok((await dashboard(financeOnly)).rows.every(r=>r.contactId===null));
    assert.equal((await financeLedger(session)).rows.length,19);
    subscriptions[0]!.description = "Manutenção mensal";
    subscriptions[0]!.status = "INACTIVE";
    const changed = (token:string) => asaasWebhook(new Request("http://127.0.0.1", {
      method:"POST", headers:{"asaas-access-token":token},
      body:JSON.stringify({id:"evt_demo",event:"SUBSCRIPTION_UPDATED",subscription:{id:"sub_0",description:"Não confiar no corpo"}}),
    }),org,"sandbox");
    assert.equal((await changed("token-incorreto")).status,401);
    assert.equal((await changed(key)).status,200);
    assert.equal((await changed(key)).status,200);
    assert.equal((await financeLedger(session)).choices.find(c=>c.id==="sub_0")?.title,"Manutenção mensal");
    assert.equal((await dashboard(session)).metrics.active,18);
    assert.equal((await dashboard(session)).metrics.mrr,180000);
    assert.deepEqual([...new Set(requests)],["GET"]);
    assert.equal((await sql`select * from asaas_payer_link where organization_id=${org} and linked`).length,0);
    assert.equal((await sql`select * from scheduled_chat where organization_id=${org}`).length,0);
    assert.equal((await sql`select * from recurring_billing where organization_id=${org}`).length,0);
    console.log("OK | 19 assinaturas, fatura, isolamento, contato, falha parcial, concorrência, webhook, MRR e extrato. Somente GET.");
  } finally {
    globalThis.fetch = fetchOriginal;
    await sql`delete from organization where id in (${org},${other})`;
    await sql`delete from "user" where id=${userId}`;
    await sql.end();
  }
}
void main();
