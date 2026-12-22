import { readFileSync } from "node:fs";
import { expect, it, vi, afterEach } from "vitest";
import postgres from "postgres";
import { postConversions } from "@/server/marketing/post-conversions";
import { loadPostConversions } from "@/server/marketing/post-conversion-query";

const mocks = vi.hoisted(() => ({
  owner: vi.fn(),
  show: vi.fn(),
  sql: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: mocks.sql }));
vi.mock("@/server/marketing/access", () => ({ marketingOwner: mocks.owner }));
vi.mock("@/server/instagram/automation-store", () => ({
  showInstagramAutomations: mocks.show,
}));
const id = "afbeb30b-9c90-4e65-8c0d-f421323408b9";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});
it("não acessa dados de conversão sem escopo, módulo ou ID válido", async () => {
  mocks.owner
    .mockResolvedValueOnce(null)
    .mockResolvedValue({ role: "owner", organizationId: "a" });
  mocks.show.mockResolvedValue(false);
  for (const target of [id, id, "x"])
    expect(await postConversions(target)).toHaveProperty("message");
  expect(mocks.sql).not.toHaveBeenCalled();
});
it("não mistura simulação com dados reais", async () => {
  mocks.owner.mockResolvedValue({ role: "owner", organizationId: "a" });
  mocks.show.mockResolvedValue(true);
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect((await postConversions(id)).message).toMatch(/Simulação/);
  expect(mocks.sql).not.toHaveBeenCalled();
});

const url = process.env.LOCAL_POST_CONVERSIONS_TEST_DB;
it.runIf(url?.startsWith("postgres://postgres:test@127.0.0.1:"))(
  "PostgreSQL isolado · deduplica respostas, leads, etapas e vendas e respeita janelas e contas",
  async () => {
    const sql = postgres(url!, { max: 1 });
    mocks.sql.mockReturnValue(sql);
    try {
      await sql.unsafe(`
 set search_path to pg_temp;
 create temporary table marketing_social_post(organization_id text,id uuid,document jsonb,state text,simulation boolean,targets jsonb);
 create temporary table instagram_automation(id text,organization_id text,connection_key text,post_id text);
 create temporary table instagram_automation_event(id text,organization_id text default 'a',connection_key text default 'zernio:ig',kind text default 'comment',post_id text default '123',comment_deleted_at timestamptz,automation_id text default 'rule',lead_id text,received_at timestamptz default '2026-01-01',direct_sent_at timestamptz default '2026-01-01',direct_recipient_id text,public_status text,state text);
 create temporary table contact(id text,organization_id text,channel text,wa_identity text);
 create temporary table conversation(id text,organization_id text,contact_id text,channel text,is_test boolean,crm_confidential boolean);
 create temporary table message(organization_id text,conversation_id text,direction text,created_at timestamp,wa_timestamp timestamp);
 create temporary table lead(id text,organization_id text default 'a',stage_id text default 'won',contact_id text,amount_cents int,currency text default 'BRL',removed_from_funnel_at timestamp);
 create temporary table pipeline_stage(id text,organization_id text,funnel_id text,kind text);
 create temporary table sales_funnel(id text,organization_id text,qualified_stage text);
 create temporary table lead_stage_event(lead_id text,organization_id text,to_stage_kind text,to_stage_id text,occurred_at timestamp);
 ${readFileSync("drizzle/0202_post_automation.sql", "utf8")}
 insert into marketing_social_post values ('a','${id}','{"instagramAutomation":{"accountId":"ig"}}','published',false,'[{"accountId":"ig","instagramId":"123","status":"published"}]','bound');
 insert into instagram_automation values('rule','a','zernio:ig','123','${id}');
 alter table instagram_automation add column settings jsonb;
 insert into instagram_automation_event(id,lead_id,direct_recipient_id,public_status) values ('1','l','one','sent'),('2','l','one',null),('3','m','two',null),('4','x','three',null),('5','y','four',null);
 insert into instagram_automation_event(id,organization_id,connection_key,automation_id) values('6','b','zernio:ig','rule'),('7','a','zernio:other','rule'),('8','a','zernio:ig',null);
 insert into contact values('c','a','instagram','ig:one'),('d','a','instagram','ig:two');
 insert into conversation values('cv','a','c','instagram',false,false),('cv2','a','d','instagram',false,false);
 insert into message values ('a','cv','in','2026-01-04',null),('a','cv','in','2026-01-05',null),('a','cv2','in','2026-01-08',null);
 insert into lead(id,contact_id,amount_cents) values('l','c',12345),('m','d',null),('x','u',777),('y','v',888);
 insert into pipeline_stage values('won','a','f','won');
 insert into sales_funnel values('f','a','q');
 insert into lead_stage_event values ('l','a','open','q','2026-01-03'),('l','a','won','won','2026-01-04'),('l','a','won','won','2026-01-05'),('m','a','won','won','2026-01-05'),('x','a','won','won','2025-12-30'),('y','a','won','won','2026-02-10');
 `);
      expect(await loadPostConversions("b", id)).toBeNull();
      expect(await loadPostConversions("a", id)).toEqual({
        comments: 6,
        triggers: 5,
        directs: 5,
        publicReplies: 1,
        recipients: 4,
        returns: 1,
        leads: 4,
        qualified: 1,
        withoutStage: 0,
        sales: 2,
        missingAmounts: 1,
        revenue: [{ currency: "BRL", cents: 12345 }],
      });
      await sql`insert into instagram_automation_event(id,lead_id,direct_recipient_id,received_at,direct_sent_at,post_id,automation_id) values('9','l','one','2026-01-02','2026-01-02','456','other')`;
      expect(await loadPostConversions("a", id)).toMatchObject({
        returns: 0,
        qualified: 0,
        sales: 1,
        revenue: [],
        missingAmounts: 1,
      });
      await sql`update conversation set crm_confidential=true`;
      expect(await loadPostConversions("a", id)).toMatchObject({
        leads: 2,
        sales: 0,
      });
      await sql`update instagram_automation set post_id='789',social_post_id=null,settings='{"postIds":["789","123"]}'`;
      await sql`update marketing_social_post set document=jsonb_set(document,'{instagramAutomation,ruleId}','"rule"')`;
      expect(await loadPostConversions("a", id)).toMatchObject({
        comments: 6,
        triggers: 5,
      });
      await sql`update instagram_automation set post_id='other',settings=null`;
      expect(await loadPostConversions("a", id)).toBeNull();
    } finally {
      await sql.end();
    }
  },
);
