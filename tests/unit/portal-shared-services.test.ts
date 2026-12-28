import { test, expect, vi } from "vitest";
import postgres from "postgres";
import { portalServices, supportOptions } from "@/server/customer-portal/services";
import { createRequest, portalThread, portalRequests, UnavailablePortalService } from "@/server/customer-portal/requests";
import { portalItem, type PortalRow } from "@/lib/portal-inbox";
import type { PortalMember } from "@/server/customer-portal/access";

const db = postgres("postgres://postgres:postgres@127.0.0.1:5432/vocero", {
  max: 1,
  connection: { search_path: "pg_temp,pg_catalog" },
  onnotice: () => {},
});
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/server/customer-portal/access", () => ({
  portalPermissions: (role: string) => ({ finance: role !== "support", support: role !== "finance" }),
}));
vi.mock("@/server/agency/service", () => ({
  agencyPortalView: async () => [{ id: "shared-project" }],
}));

test("suporte recebe apenas dados públicos para a seleção", () => {
  const rows = [
    { id: "a", name: "Site", state: "paused" as const, amount: 400 },
    { id: "b", name: "Tráfego", state: "ended" as const, amount: 900 },
  ];
  expect(supportOptions(rows)).toEqual([{ id: "a", name: "Site", state: "paused" }]);
  expect(portalItem({ title: "Ajuda", serviceName: "Site" } as PortalRow).subject).toBe("Site · Ajuda");
});

test.runIf(process.env.ACADEMY_LOCAL_TEST === "1")("portal isola serviços, chamados e projetos do contato", async () => {
  const member: PortalMember = { id: "user", org: "A", contactId: "owner", name: "Teste", email: "test@example.test", role: "manager" };
  try {
    await db.unsafe(`
      create temp table contact(id text, organization_id text, name text, archived_at timestamp);
      create temp table pipeline_stage(id text, organization_id text, kind text);
      create temp table lead(id text primary key, organization_id text, contact_id text, stage_id text, service_name text,
        deal_title text, portal_shared boolean, service_state text, amount_cents int default 400, currency text default 'BRL', deal_cycle text default 'once', removed_from_funnel_at timestamp);
      create temp table customer_portal_request(id text default gen_random_uuid()::text, organization_id text, contact_id text,
        lead_id text,title text,status text default 'open',updated_at timestamp default now(),task_id text);
      create temp table customer_portal_message(id text default gen_random_uuid()::text, organization_id text,
        request_id text,author text,body text, attachment_name text, attachment bytea, created_at timestamp default now());
      create temp table agency_project(id text,organization_id text,proposal_id text,published boolean);
      create temp table crm_proposal(id text, organization_id text, contact_id text, lead_id text, status text);
      insert into contact values ('owner','A','Contato',null), ('other','A','Outro',null), ('owner','B','Externo',null);
      insert into pipeline_stage values ('yes','A','won'),('no','A','open'),('other','B','won');
      insert into lead(id,organization_id,contact_id,stage_id,service_name,deal_title,portal_shared,service_state) values
       ('site','A','owner','yes','Site','Interno',true,'active'),
       ('traffic','A','owner','yes','Tráfego','Campanha interna',true,'paused'),
       ('done','A','owner','yes','Encerrado',null,true,'ended'),
       ('other','A','other','yes','De outro contato',null,true,'active'),
       ('draft','A','owner','no','Em negociação',null,true,'active'),
       ('private','A','owner','yes','Privado',null,false,'active'),
       ('missing','A','owner','yes',' ','Comentário privado',true,'active'),
       ('external','B','owner','other','De outra empresa',null,true,'active');
      insert into crm_proposal values ('pr','A','owner','site','accepted');
      insert into agency_project values ('shared-project','A','pr',true),('private-project','A','pr',true);
    `);
    const rows = await portalServices(member, true);
    expect(rows.map(row => row.name)).toEqual(["Site", "Tráfego", "Encerrado"]);
    expect(rows[0]?.projects.map(project => project.id)).toEqual(["shared-project"]);
    expect((await portalServices({ ...member, role: "finance" }, true))[0]?.projects).toEqual([]);
    expect((await portalServices({ ...member, role: "support" }))[0]?.amount).toBeNull();
    for (const id of ["other", "done", "draft", "private", "missing", "external"])
      await expect(createRequest(member,"Pedido","Texto",null,id)).rejects.toBeInstanceOf(UnavailablePortalService);
    await expect(createRequest({...member,role:"finance"},"Pedido","Texto",null,"site")).rejects.toBeInstanceOf(UnavailablePortalService);
    const id = await createRequest(member,"Pedido","Texto",null,"site");
    await createRequest(member,"Geral","Texto",null);
    await createRequest(member,"Campanha","Texto",null,"traffic");
    expect(await portalRequests("A", "owner")).toHaveLength(3);
    expect(await portalRequests("A", "owner", false, "site")).toHaveLength(1);
    expect((await portalThread("A",id))?.request.serviceName).toBe("Site");
    expect((await portalThread("A",id,undefined,true))?.request.serviceId).toBe("site");
    expect((await portalThread("A",id,"owner",true))?.request.serviceId).toBeUndefined();
    expect(await portalThread("A",id,"other")).toBeNull();
    await db`update lead set portal_shared=false where id='site'`;
    expect((await portalThread("A",id,"owner"))?.request.serviceName).toBeNull();
  } finally {
    await db.end();
  }
});
