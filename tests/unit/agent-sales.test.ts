import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { interest, forecast, objection } from "@/lib/agent-sales";
import { GET, POST } from "@/app/api/agent/sales/route";
import { GET as queue } from "@/app/api/agent/opportunities/route";
const session = vi.hoisted(() => ({
  organizationId: "",
  userId: "",
  role: "owner",
}));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 6).toString("base64") }),
}));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/lib/api", () => ({
  withAuth:
    (fn: (s: typeof session, r: Request) => Promise<Response>) =>
    (r: Request) =>
      fn(session, r),
  apiError: (status: number) => new Response(null, { status }),
  parseBody: async (
    req: Request,
    schema: { parse: (body: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await req.json()) }),
}));
it("prioriza o sinal explícito mais recente, sem confundir demora e interesse", () => {
  const run = (...msgs: string[]) =>
    interest(msgs.map((text, id) => ({ text, id: String(id), date: "" })))
      .value;
  expect(run()).toBe("Indeterminado");
  expect(run("Oi, ainda aguardando")).toBe("Indeterminado");
  expect(run("Não quero comprar", "Me manda o Pix")).toBe("Frio");
  expect(run("Qual o preço?")).toBe("Morno");
  expect(run("Como faço para pagar?")).toBe("Quente");
  expect(objection("Está caro")).toBe("Preço");
  expect(objection("Não posso esperar")).toBe("Prazo");
});
it("oculta taxas sem volume ou variação suficientes", () => {
  expect(forecast(29, 10, 12, 4).chance).toBeNull();
  expect(forecast(40, 40, 15, 3).chance).toBeNull();
  expect(forecast(40, 20, 9, 4).chance).toBeNull();
  expect(forecast(40, 20, 10, 6)).toMatchObject({ chance: 50, error: 10 });
});
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "isola fichas, preserva revisão humana e separa as duas janelas de fechamento",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Somente teste local");
    const pg = postgres(url),
      db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const org = crypto.randomUUID(),
      id = crypto.randomUUID();
    Object.assign(session, { organizationId: org, userId: id });
    const req = (body?: object) =>
      new Request(
        "http://localhost/api/agent/sales?conversation=" + id,
        body
          ? {
              method: "POST",
              body: JSON.stringify({ conversation: id, revision: 0, ...body }),
            }
          : undefined,
      );
    try {
      await pg`insert into organization(id,name) values(${org},'QA')`;
      await pg`insert into "user"(id,name,email) values(${id},'QA',${id + "@example.invalid"})`;
      await pg`insert into pipeline_stage(id,organization_id,name,position,kind) select ${id}||k,${org},k,1,k from unnest(array['open','won','lost']) k`;
      await pg`insert into contact(wa_identity,id,organization_id,name) select ${id}||n,${id}||n,${org},'QA' from generate_series(0,40)n`;
      await pg`insert into conversation(id,organization_id,contact_id) select case when n=0 then ${id} else ${id}||n end,${org},${id}||n from generate_series(0,40)n`;
      await pg`insert into lead(id,organization_id,contact_id,stage_id) select ${id}||n,${org},${id}||n,${id}||case when n=0 then 'open' when n%2=0 then 'won' else 'lost' end from generate_series(0,40)n`;
      await pg`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_id,to_stage_name,to_stage_kind,loss_reason,occurred_at) select l.id||k,${org},l.id,l.contact_id,case when k=0 then ${id + "open"} else l.stage_id end,'Teste',case when k=0 then 'open' else s.kind end,case when k=1 and s.kind='lost' then 'precio' end,now()-case when k=0 then interval '130 days' when substring(l.id from 37)::int<=30 then interval '100 days' else interval '10 days' end from lead l join pipeline_stage s on s.id=l.stage_id cross join generate_series(0,1)k where l.organization_id=${org} and s.kind<>'open'`;
      await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${id},${org},${id},'in','Está caro')`;
      expect((await (await queue(req())).json()).items).toHaveLength(1);
      const review = {
        op: "objection",
        value: "Preço",
        message: id,
        decision: "draft",
        text: "Conferir alternativas",
      };
      expect((await POST(req({ ...review, message: "foreign" }))).status).toBe(
        409,
      );
      expect((await POST(req(review))).ok).toBe(true);
      expect((await POST(req(review))).status).toBe(409);
      expect(
        (await POST(req({ ...review, revision: 1, decision: "rejected" }))).ok,
      ).toBe(true);
      expect(
        (
          await POST(
            req({ op: "heat", text: "Pedido de contrato", value: "Quente" }),
          )
        ).ok,
      ).toBe(true);
      const data = await (await GET(req())).json();
      expect(data.reviews).toHaveLength(2);
      expect(data.prediction).toMatchObject({
        train: 30,
        test: 10,
        chance: 50,
        error: 0,
      });
      session.organizationId = crypto.randomUUID();
      expect((await GET(req())).status).toBe(409);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${id}`;
      await pg.end();
      delete db.__wordpanecrmSql;
    }
  },
);
