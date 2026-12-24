import { beforeAll, afterAll, expect, it, describe, vi } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { GET, POST } from "@/app/api/labels/segments/route";

const url = process.env.LABEL_SEGMENTS_TEST_DATABASE || "";
const { auth } = vi.hoisted(() => ({
  auth: { org: "one", restricted: false },
}));
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/api", async (actual) => ({
  ...(await actual<typeof import("@/lib/api")>()),
  withAuth:
    (handler: (s: unknown, r: Request) => Promise<Response>) => (r: Request) =>
      handler(
        { organizationId: auth.org, role: "owner", access: { memberId: "m" } },
        r,
      ),
}));
vi.mock("@/lib/auth/crm-access", () => ({
  canUseModule: () => true,
  needsConversationFilter: () => auth.restricted,
}));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
const schema = "qa_segments_" + crypto.randomUUID().replaceAll("-", "");
let db: ReturnType<typeof postgres>;
describe.runIf(
  /^postgresql:\/\/postgres:[a-z0-9]+@127\.0\.0\.1:\d+\/qa_segments$/.test(url),
)("Segmentos na API com PostgreSQL isolado", () => {
  beforeAll(async () => {
    db = postgres(url, { max: 1, onnotice: () => {} });
    const fixture = readFileSync("tests/e2e/label-segments.sql", "utf8").split(
      "\\ir",
    )[0]!;
    await db.unsafe(
      fixture
        .replace("begin;", "")
        .replace("set local", "set")
        .replaceAll("qa_segments", schema),
    );
    await db.unsafe(readFileSync("drizzle/0225_label_segments.sql", "utf8"));
    await db.unsafe(`alter table contact add column name text;
  alter table crm_label add column name text,add column category text;
  create function crm_can_read_contact(org text,ct text,member text,scope text,triage boolean) returns boolean language sql as $$ select ct='visible' $$;
  insert into organization values('one'),('two');
  insert into contact(organization_id,id,name,created_at) values ('one','visible','Visível',now()-interval '10 days'),('one','hidden','Oculto',now()-interval '10 days'),('two','other','Outro',now()-interval '10 days');`);
  });
  afterAll(async () => {
    if (db) {
      await db.unsafe(`drop schema if exists ${schema} cascade`);
      await db.end();
    }
  });
  const endpoint = "http://localhost/api/labels/segments";
  const post = (body: unknown) =>
    POST(new Request(endpoint, { method: "POST", body: JSON.stringify(body) }));
  const filter = { mode: "all", included: [], excluded: [], days: 3 };
  it("preserva a empresa, o acesso e a revisão de público", async () => {
    const id = crypto.randomUUID();
    await db`insert into crm_label(organization_id,id,name,category) values('one',${id},'VIP','Vendas')`;
    await db`insert into crm_contact_label values('one','visible',${id})`;
    const byLabel = { ...filter, included: [id] };
    expect(
      await (await post({ op: "preview", filter: byLabel })).json(),
    ).toEqual({ sample: ["Visível"], total: 1 });
    auth.org = "two";
    expect(
      (await post({ op: "save", name: "Inválido", filter: byLabel })).status,
    ).toBe(422);
    auth.org = "one";
    expect((await post({ op: "preview", filter })).status).toBe(200);
    const data = await (
      await post({ op: "save", name: "Sem conversa", filter })
    ).json();
    expect(data.id).toBeTruthy();
    auth.restricted = true;
    expect((await post({ op: "archive", id: data.id })).status).toBe(403);
    expect(await (await post({ op: "preview", filter })).json()).toEqual({
      sample: ["Visível"],
      total: 1,
    });
    const rows = await (await GET(new Request(endpoint + "?overview"))).json();
    expect(rows.segments[0]).toMatchObject({ ...filter, total: 1 });
    auth.restricted = false;
    auth.org = "two";
    expect((await post({ op: "archive", id: data.id })).status).toBe(422);
    expect(
      (await (await GET(new Request(endpoint))).json()).segments,
    ).toHaveLength(0);
    auth.org = "one";
    expect((await post({ op: "archive", id: data.id })).status).toBe(200);
  });
});
