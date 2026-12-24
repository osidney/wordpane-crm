import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { recordMutation, recordRequest } from "@/lib/record-labels";
import { GET, POST } from "@/app/api/labels/records/route";

const session = { organizationId: "org", userId: "user", role: "member" };
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/api", () => ({
  withAuth:
    (fn: (s: typeof session, r: Request) => Promise<Response>) =>
    (r: Request) =>
      fn(session, r),
  apiError: (status: number) => new Response(null, { status }),
  parseBody: async (r: Request) => ({
    ok: true,
    data: recordMutation.parse(await r.json()),
  }),
}));
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/server/oauth/puerta", () => ({
  mismoOrigen: (req: Request) =>
    req.headers.get("Origin") === "http://localhost",
}));
vi.mock("@/server/verticals/access", () => ({ verticalActive: () => true }));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: () => true }));
vi.mock("@/server/prospecting/access", () => ({
  prospectingEnabled: () => true,
}));

const labelId = "e9dbaf1a-c36a-468d-9cec-f2a16309aca6";
const data = { kind: "lead", id: "deal", labelId, add: true };
it("rejeita injeção de organização e registros não suportados", () => {
  expect(
    recordMutation.safeParse({ ...data, organizationId: "other" }).success,
  ).toBe(false);
  expect(recordMutation.safeParse({ ...data, kind: "contact" }).success).toBe(
    false,
  );
  expect(recordMutation.safeParse({ ...data, kind: "task" }).success).toBe(
    false,
  );
  expect(
    recordMutation.safeParse({ ...data, kind: "task", id: labelId }).success,
  ).toBe(true);
});
it("limita lotes e restringe o histórico a um único registro", () => {
  const q = { kind: "conversation", ids: ["a", "b"], detail: false };
  expect(recordRequest.safeParse(q).success).toBe(true);
  expect(recordRequest.safeParse({ ...q, detail: true }).success).toBe(false);
  expect(
    recordRequest.safeParse({ ...q, ids: Array(101).fill("a") }).success,
  ).toBe(false);
});
const endpoint = "http://localhost/api/labels/records";
it("bloqueia mutação de fora do CRM antes de tocar no banco", async () => {
  expect((await POST(new Request(endpoint, { method: "POST" }))).status).toBe(
    403,
  );
});

// Optional disposable PostgreSQL fixture. Always use a fresh, isolated schema.
const port = Number(process.env.RECORD_LABELS_TEST_PORT);
it.runIf(port > 0)(
  "isola vínculos, equipes, histórico e remoções no PostgreSQL",
  async () => {
    db = postgres({
      host: "127.0.0.1",
      port,
      username: "postgres",
      database: "postgres",
      max: 1,
    });
    const schema = "labels_test_" + Math.floor(Math.random() * 1e10);
    const write = async (kind: string, id: string, add = true) =>
      (
        await POST(
          new Request(endpoint, {
            method: "POST",
            headers: { Origin: "http://localhost" },
            body: JSON.stringify({ kind, id, add, labelId }),
          }),
        )
      ).status;
    const read = (kind: string, id: string) =>
      GET(new Request(endpoint + "?kind=" + kind + "&detail&id=" + id));
    try {
      await db`create schema ${db(schema)}`;
      await db`set search_path to ${db(schema)}`;
      await db.unsafe(`
 create table crm_label(organization_id text,id uuid,archived bool default false,name text, category text,color int,hex text,apply_team uuid,primary key(organization_id,id));
 create table "user"(id text,name text);
 create table member(organization_id text,id text,user_id text,crm_groups uuid[]);
 create table lead(organization_id text,id text,removed_from_funnel_at timestamptz);
 create table conversation(organization_id text,id text,is_test bool);
 create table crm_task(organization_id text,id uuid,parent_id uuid,creator_id text,assignee_id text,coassignee_ids text[],participant_ids text[]);
 create table agency_project(organization_id text,id uuid);
 create table prospect_company(organization_id text,id uuid);
 insert into lead values('org','deal',null),('other','else',null);
 insert into conversation values('org','deal',false),('org','test',true);
 insert into member values('org','me','user','{}');
 insert into crm_task values ('org','${labelId}',null,'other',null,'{}','{me}');
 insert into agency_project values('org','${labelId}');
 insert into prospect_company values('org','${labelId}');
 insert into crm_label(organization_id,id,name) values ('org','${labelId}','VIP');
 `);
      await db.unsafe(readFileSync("drizzle/0224_record_labels.sql", "utf8"));
      expect(await write("lead", "else")).toBe(403);
      expect(await write("conversation", "test")).toBe(403);
      expect(await write("lead", "deal")).toBe(200);
      expect(await write("lead", "deal")).toBe(200);
      expect((await (await read("lead", "deal")).json()).history).toHaveLength(
        1,
      );
      expect(
        (await (await read("conversation", "deal")).json()).links,
      ).toHaveLength(0);
      expect(await write("conversation", "deal")).toBe(200);
      expect(await write("task", labelId)).toBe(403);
      await db`update crm_task set assignee_id='me'`;
      for (const kind of ["task", "project", "prospect"])
        expect(await write(kind, labelId)).toBe(200);
      await db`update crm_label set apply_team=${labelId}`;
      expect(await write("lead", "deal", false)).toBe(403);
      await db`update member set crm_groups=array[${labelId}::uuid]`;
      expect(await write("lead", "deal", false)).toBe(200);
      expect((await (await read("lead", "deal")).json()).history).toHaveLength(
        2,
      );
      await db`delete from lead`;
      expect(
        await db`select * from crm_record_label_history where record_kind='lead'`,
      ).toHaveLength(0);
      expect(await db`select * from crm_record_label`).toHaveLength(4);
    } finally {
      await db`drop schema if exists ${db(schema)} cascade`;
      await db.end();
    }
  },
);
