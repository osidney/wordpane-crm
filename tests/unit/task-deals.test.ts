import { test, expect } from "vitest";
import postgres from "postgres";
import { presets } from "@/lib/auth/crm-access";
import { dealDescription, proposalDealName, taskDealNames } from "@/server/tasks/task-deals";

test("identificação comercial evita repetição de nome e preserva o tipo de serviço", () => {
  expect(dealDescription({title:"Site", service:" Site "})).toBe("Site");
  expect(dealDescription({title:"Loja",service:"Hospedagem"})).toBe("Loja · Hospedagem");
  expect(dealDescription({service:" " })).toBe("");
});

test.runIf(process.env.ACADEMY_LOCAL_TEST === "1")("tarefas e propostas respeitam o vínculo explícito, empresa, contato e acesso ao funil", async () => {
  const sql = postgres("postgres://postgres:postgres@127.0.0.1:5432/vocero", {
    max: 1,
    connection: { search_path: "pg_temp,pg_catalog" },
    onnotice: () => {},
  });
  try {
    const owner = { organizationId: "A", userId: "u", role: "owner" };
    const support = { ...owner, role: "member", access: { memberId: "m", confidential: false, policy: presets.Atendimento! } };
    await sql.unsafe(`
      create temp table contact(id text, organization_id text, name text, archived_at timestamp);
      create temp table lead(id text, organization_id text, contact_id text, deal_title text, service_name text, removed_from_funnel_at timestamp);
      create temp table crm_task(organization_id text, links jsonb);
      create temp table crm_proposal(organization_id text, contact_id text, lead_id text);
      insert into contact values ('c','A','Cliente',null),('c','B','Outro',null);
      insert into lead values ('a','A','c','Loja','Site',null),('b','A','c','Anúncios','Anúncios',null),
        ('d','B','c','Externo','Loja',null),('e','A','c','Arquivo',null,now());
      insert into crm_task values ('A','[{"kind":"lead","id":"b"},{"kind":"lead","id":"a"},{"kind":"lead","id":"d"},
       {"kind":"lead","id":"e"},{"kind":"contact","id":"c"}]');
      insert into crm_proposal values ('A','c','a'), ('A','outro','a');
    `);
    const [task] = await sql`select ${taskDealNames(sql,owner)} as labels, ${taskDealNames(sql,support)} as restricted from crm_task t`;
    expect(task).toEqual({ labels: "Cliente · Anúncios / Cliente · Loja · Site", restricted: null });
    const proposals = await sql`select ${proposalDealName(sql,owner)} as title from crm_proposal p order by contact_id`;
    expect(proposals.map(row => row.title)).toEqual(["Loja · Site", null]);
    await sql`update crm_task set links='[{"kind":"contact","id":"c"}]'`;
    const [generic] = await sql`select ${taskDealNames(sql,owner)} as labels from crm_task t`;
    expect(generic?.labels).toBeNull();
  } finally {
    await sql.end();
  }
});
