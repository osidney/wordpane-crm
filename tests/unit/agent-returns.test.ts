import { mergeOutcomes } from "@/server/ai/agent-outcomes";
import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { csvEntry, metrics, type Entry } from "@/lib/agent-returns";
import { GET, POST } from "@/app/api/agent/returns/route";
const session = vi.hoisted(() => ({
  role: "owner",
  userId: crypto.randomUUID(),
  organizationId: crypto.randomUUID(),
}));
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({ config: { agents: [] } }),
  accounts: async () => [],
}));
vi.mock("@/server/analytics/period", async (original) => ({
  ...(await original<typeof import("@/server/analytics/period")>()),
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (fn: (s: typeof session, r: Request) => Promise<Response>) =>
    (r: Request) =>
      fn(session, r),
  parseBody: async (
    req: Request,
    schema: { parse: (body: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await req.json()) }),
  apiError: (status: number) => new Response(null, { status }),
}));
it("não calcula retorno com custo incompleto ou valor ausente", () => {
  const s = {
    agent: "a",
    channel: "c",
    pending: 0,
    cost: 5,
    events: 2,
    cents: 1500,
    won: 1,
    unknown: 0,
  };
  const totals = [s, { ...s, channel: "c2", pending: 1, won: 0, cents: 0 }];
  expect(mergeOutcomes([{ agent: "a", cost: "99", won: 2 }], totals, []))
    .toMatchObject([{ agent: "a", cost: "10", won: 1, unpriced: 1 }]);
  expect(metrics(totals).perWin).toBeNull();
  expect(metrics([s]).roi).toBe(200);
  for (const change of [{ cost: 0 }, { unknown: 1 }, { pending: 1 }])
    expect(metrics([{ ...s, ...change }]).roi).toBeNull();
  expect(metrics([s, { ...s, won: 0, cents: 0 }]).perWin).toBe(10);
});
it("protege o CSV e preserva o preço pendente", () => {
  const csv = csvEntry({
    id: "=2",
    at: "a",
    agent: "a",
    channel: "c",
    kind: "k",
    provider: "p",
    model: "m",
    state: "done",
    estimate: "0.0001",
    cost: null,
  } as Entry);
  expect(csv).toContain("'=2");
  expect(csv).toContain("0,0001;;Pendente");
});
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "atribui um ganho uma vez antes do filtro e exporta somente o canal selecionado",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Somente local");
    const pg = postgres(url),
      db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const org = session.organizationId,
      id = crypto.randomUUID();
    const get = (query: string) =>
      GET(new Request("http://localhost/api/agent/returns?" + query));
    try {
      await pg`insert into organization(id,name) values(${org},'QA')`;
      await pg`insert into pipeline_stage(id,organization_id,name,position,kind) values(${id},${org},'Ganho',1,'won')`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values(${id},${id},${org},'QA')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await pg`insert into lead(id,organization_id,contact_id,stage_id,amount_cents,currency) values(${id},${org},${id},${id},1500,'BRL')`;
      await pg`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_id,to_stage_name,to_stage_kind,occurred_at) values(${id},${org},${id},${id},${id},'Ganho','won',now() at time zone 'UTC')`;
      for (const n of [1, 2]) {
        await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${id + n},${org},${id},'in','QA')`;
        await pg`insert into agent_turn(organization_id,id,revision,conversation_id,message_id,agent,mode,stage,channel,reason,state,sent_at) values(${org},${id + n},1,${id},${id + n},${"a" + n},'auto',${id},${"c" + n},'QA','sent',now()-${3 - n}::int*interval '1 minute')`;
        await pg`insert into agent_usage(organization_id,id,agent,channel,kind,provider,model,estimate,cost,state) values(${org},${id + n},${"a" + n},${"c" + n},'gen','qa','m',2,2,'done')`;
      }
      const report = await (await get("channel=c1")).json();
      expect(report.rows).toMatchObject([
        { agent: "a2", won: 1, cents: 1500 },
        { agent: "a1", won: 0 },
      ]);
      expect(report.entries).toHaveLength(1);
      await pg`update agent_turn set sent_at=now()+interval '1 minute' where organization_id=${org} and id=${id+2}`;
      expect((await (await get("")).json()).rows[0]).toMatchObject({agent:"a1",won:1});
      const csv = await (await get("channel=c2&csv=1")).text();
      expect(csv).toContain(id + 2);
      expect(csv).not.toContain(id + 1);
      await pg`update agent_usage set cost=null where organization_id=${org} and id=${id + 2}`;
      const reconcile = (value: string) =>
        POST(
          new Request("http://localhost/api/agent/returns", {
            method: "POST",
            body: JSON.stringify({ id: id + 2, value, confirmed: true }),
          }),
        );
      await pg`update agent_usage set state='reserved' where organization_id=${org} and id=${id+2}`;
      expect((await reconcile("0")).status).toBe(409);
      await pg`update agent_usage set created_at=now()-interval '2 hours' where organization_id=${org} and id=${id+2}`;
      session.organizationId = crypto.randomUUID();
      expect((await reconcile("2")).status).toBe(409);
      session.organizationId = org;
      expect((await reconcile("0,00123")).status).toBe(200);
      expect((await reconcile("0.00123")).status).toBe(200);
      expect((await reconcile("5")).status).toBe(409);
      const [saved] =
        await pg`select * from agent_usage where organization_id=${org} and id=${id + 2}`;
      expect(saved?.reconciled_by).toBe(session.userId);
      expect(saved?.reconciled_at).toBeTruthy();
      expect(Number(saved?.cost)).toBe(0.00123);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg.end();
      delete db.__wordpanecrmSql;
    }
  },
);

it("identifica agentes de rascunhos distintos e preserva o nome histórico", () => {
  const sample = { channel: "test", cost: 0, won: 0, pending: 1, events: 1, cents: 0, unknown: 0 };
  const merged = mergeOutcomes(
    [{ agent: "old", label: "Lia" }],
    ["old", "00112233-1", "8899aabb-2"].map(agent => ({ ...sample, agent })),
    [],
  );
  expect(merged.map(m => m.label)).toEqual(["Lia", "Agente anterior · 00112233", "Agente anterior · 8899aabb"]);
});
