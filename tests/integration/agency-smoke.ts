// Run against a disposable, empty PostgreSQL database with the migrations applied.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { agencyOverview, agencyPortalAccess, agencyPortalView, reviewAgencyDelivery } from "@/server/agency/service";

async function main() {
  const db = getSql();
  const org = "agency-test-" + randomUUID();
  const unrelatedOrg = "agency-other-" + randomUUID();
  const primary = org + "-primary", viewer = org + "-viewer", stranger = org + "-stranger";
  try {
    await db`insert into organization(id,name) values(${org},'Agência QA'),(${unrelatedOrg},'Outro negócio')`;
    await db`insert into settings_module(organization_id,module) values(${org},'agency'),(${unrelatedOrg},'agency')`;
    await db`insert into contact(id,organization_id,wa_identity,name)
      values(${primary},${org},${primary},'Rafaela'),(${viewer},${org},${viewer},'Daniel'),
            (${stranger},${unrelatedOrg},${stranger},'Pessoa de outro negócio')`;
    const [account] = await db<{id:string}[]>`insert into agency_account(organization_id,name)
      values(${org},'Estúdio Ipê') returning id`;
    assert.ok(account);
    await db`insert into agency_contact(organization_id,account_id,contact_id,role)
      values(${org},${account.id},${primary},'approval'),(${org},${account.id},${viewer},'finance')`;
    const [project] = await db<{id:string}[]>`insert into agency_project(organization_id,account_id,title,published)
      values(${org},${account.id},'Identidade visual',true) returning id`;
    assert.ok(project);
    await db`insert into agency_project(organization_id,account_id,title,published)
      values(${org},${account.id},'Projeto em planejamento interno',false)`;
    const [delivery] = await db<{id:string}[]>`insert into agency_delivery(organization_id,project_id,title,state,due_date)
      values(${org},${project.id},'Logotipo','review',current_date-1) returning id`;
    assert.ok(delivery);
    await db`insert into agency_delivery(organization_id,project_id,title)
      values(${org},${project.id},'Rascunho de identidade')`;
    await db`insert into agency_contract(organization_id,account_id,title,monthly_cents,starts_on,renews_on)
      values(${org},${account.id},'Comunicação mensal',159900,current_date-20,current_date+10)`;

    assert.equal(await agencyPortalAccess(org, primary), true);
    assert.equal(await agencyPortalAccess(org, stranger), false);
    assert.deepEqual(await agencyPortalView(unrelatedOrg, primary), []);
    const [visible] = await agencyPortalView(org, primary);
    assert.equal(visible?.title, "Identidade visual");
    assert.deepEqual(visible?.deliveries.map(row => row.title), ["Logotipo"]);
    assert.equal(await reviewAgencyDelivery(org, viewer, delivery.id, "approved", ""), false);
    assert.equal(await reviewAgencyDelivery(unrelatedOrg, primary, delivery.id, "approved", ""), false);
    assert.equal((await agencyOverview(org, "", false)).metrics?.monthly, "0");
    assert.equal((await agencyOverview(org, "", true)).metrics?.monthly, "159900");
    const attempts = await Promise.all([
      reviewAgencyDelivery(org, primary, delivery.id, "changes", "Troque a cor da marca."),
      reviewAgencyDelivery(org, primary, delivery.id, "approved", ""),
    ]);
    assert.equal(attempts.filter(Boolean).length, 1);
    assert.equal((await agencyOverview(org, "", true)).metrics?.reviews, 0);

    await db`delete from settings_module where organization_id=${org} and module='agency'`;
    assert.deepEqual(await agencyPortalView(org, primary), []);
    console.log("Agências: vínculos, dados públicos, isolamento, aprovação única e indicadores conferidos.");
  } finally {
    await db`delete from organization where id in (${org},${unrelatedOrg})`;
    await db.end();
  }
}

void main();
