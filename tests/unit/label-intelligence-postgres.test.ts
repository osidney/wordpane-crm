import { it, vi, expect, afterAll } from "vitest";
import postgres from "postgres";
import { GET, POST } from "@/app/api/labels/route";
import { classifyLabels } from "@/server/label-worker";
import { processLabelWorkflows } from "@/server/label-workflows";
const { owner } = vi.hoisted(() => ({
  owner: { role: "owner", organizationId: "", userId: "" },
}));
import { drizzle } from "drizzle-orm/postgres-js";
vi.mock("@/lib/db", async () => ({
  getSql: () => db,
  getDb: () => drizzle(db),
  schema: await import("@/lib/db/schema"),
}));
vi.mock("@/lib/api", async (actual) => ({
  ...(await actual<typeof import("@/lib/api")>()),
  withAuth:
    (fn: (s: unknown, r: Request) => Promise<Response>) => (r: Request) =>
      fn(owner, r),
}));
vi.mock("@/lib/auth/crm-access", () => ({
  canUseModule: () => true,
  needsConversationFilter: () => false,
}));
vi.mock("@/server/oauth/puerta", () => ({ mismoOrigen: () => true }));
vi.mock("@/server/attribution/conversions", () => ({
  reportStageChange: async () => {},
}));
vi.mock("@/lib/ai", () => ({
  chatJson: async () => ({
    ok: true,
    data: {
      labels: [
        "Interesse em cafés",
        "Interesse em doces",
        "Comando desconhecido",
      ],
    },
  }),
}));
const url = process.env.LABEL_QA_DATABASE || "";
let db: ReturnType<typeof postgres>;
afterAll(async () => {
  if (db) await db.end();
});
const endpoint = "http://localhost/api/labels";
const query = async () => {
  const r = await GET(new Request(endpoint + "?overview"));
  expect(r.status).toBe(200);
  return r.json();
};
const post = async (body: unknown) => {
  const r = await POST(
    new Request(endpoint, { method: "POST", body: JSON.stringify(body) }),
  );
  expect(r.status).toBe(200);
  return r.json();
};
it.runIf(
  /^postgresql:\/\/postgres:[a-z0-9]+@127\.0\.0\.1:\d+\/qa_labels$/.test(url),
)("classificação e fluxos em cópia descartável da demonstração", async () => {
  db = postgres(url, { max: 2 });
  const org = (owner.organizationId = "qa-" + crypto.randomUUID());
  owner.userId = org;
  await db`insert into organization(id,name) values(${org},'Teste')`;
  await db`insert into "user"(id,name,email) values(${org},'QA',${org + "@example.test"})`;
  await db`insert into member(organization_id,id,user_id,role) values(${org},${org},${org},'owner')`;
  await db`insert into contact(organization_id,id,name,wa_identity) values(${org},${org},'Teste','54321012345')`;
  await db`insert into conversation(id,organization_id,contact_id) values(${org},${org},${org})`;
  for (const [name, ai_mode] of [
    ["Interesse em cafés", "auto"],
    ["Interesse em doces", "assisted"],
    ["Retorno", "manual"],
  ])
    await post({ op: "save", name, ai_mode, color: 3, category: "Teste" });
  const catalog = await query();
  expect(catalog.insights.total).toBe(1);
  expect(catalog.insights.trend).toHaveLength(30);
  const target = catalog.labels.find(
    (l: { name: string }) => l.name === "Retorno",
  ).id;
  await db`insert into crm_label_workflow(organization_id,name,owner_id,event,config) values(${org},'Teste',${org},'message',${db.json({ name: "Teste", event: "message", terms: ["café"], add: target })})`;
  await db`insert into message(id,organization_id,conversation_id,direction,type,text) values(${org},${org},${org},'in','text','Café e doces')`;
  await db`update crm_label_inference set queued_at=now()-interval '1 minute' where organization_id=${org}`;
  await processLabelWorkflows(org);
  await classifyLabels();
  const result = await query();
  expect(result.insights.reviews).toHaveLength(1);
  expect(result.insights.ai).toBe(1);
  expect(result.links[org]).toContain(target);
  expect(result.links[org]).toHaveLength(2);
  await post({
    op: "review",
    id: result.insights.reviews[0].label_id,
    message: org,
    accept: true,
  });
  expect((await query()).links[org]).toHaveLength(3);
  const second = org + "2";
  await db`insert into pipeline_stage(id,organization_id,name,position,kind) values(${org},${org},'A',1,'open'),(${second},${org},'B',2,'open')`;
  await db`insert into crm_label_workflow(organization_id,name,owner_id,event,config) values(${org},'Etapa',${org},'stage',${db.json({ name: "Etapa", event: "stage", terms: [], sourceStage: org, move: second })})`;
  await db`insert into lead(id,organization_id,contact_id,stage_id) values(${org},${org},${org},${org})`;
  expect(await processLabelWorkflows(org)).toBe(1);
  expect(
    (await db`select stage_id from lead where organization_id=${org}`)[0]
      ?.stage_id,
  ).toBe(second);
  expect(await processLabelWorkflows(org)).toBe(0);
  expect(
    (await post({ op: "preview", dynamic_kind: "vip", threshold: 100 })).total,
  ).toBe(0);
});
