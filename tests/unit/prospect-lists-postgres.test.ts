import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getSql } from "@/lib/db";
import { POST, GET } from "@/app/api/prospecting/lists/route";
import { GET as overview } from "@/app/api/prospecting/overview/route";
import { listCompanies } from "@/server/prospecting/companies";
const auth = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/session", () => ({
  requireSession: auth,
  UnauthorizedError: class extends Error {},
}));
const db = new URL(process.env.DATABASE_URL || "postgresql://localhost/unused");
const isolated =
  process.env.PROSPECTING_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(db.hostname) &&
  /^\/qa_prospect_\w+$/.test(db.pathname);
describe.runIf(isolated)("listas e resumo da prospecção", () => {
  const org = randomUUID(),
    other = randomUUID(),
    user = randomUUID(),
    member = randomUUID(),
    a = randomUUID(),
    b = randomUUID(),
    foreign = randomUUID(),
    label = randomUUID(),
    search = randomUUID();
  const session = { organizationId: org, userId: user, role: "owner" };
  const base = process.env.APP_BASE_URL || "http://localhost:3000";
  const post = (body: unknown, origin = base) =>
    POST(
      new Request(base + "/api/prospecting/lists", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { origin, "content-type": "application/json" },
      }),
    );
  beforeAll(async () => {
    const sql = getSql();
    auth.mockResolvedValue(session);
    await sql`insert into organization(id,name,slug) values(${org},'Teste de listas',${org}),(${other},'Outra',${other})`;
    await sql`insert into "user"(id,name,email) values(${user},'Prospecção',${user + "@example.test"})`;
    await sql`insert into member(organization_id,id,user_id,role) values(${org},${member},${user},'owner')`;
    await sql`insert into settings_module(organization_id,module) values(${org},'prospecting')`;
    await sql`insert into prospect_company(organization_id,id,name) values(${org},${a},'Teste A'),(${org},${b},'Teste B'),(${other},${foreign},'Fora do escopo')`;
    await sql`insert into prospect_search(id,organization_id,request_id,spec,cadence)values(${search},${org},gen_random_uuid(),'{}','once')`;
    await sql`insert into prospect_discovery(organization_id,search_id,company_id,service,sources)values(${org},${search},${a},'Site',array['maps','instagram']),(${org},${search},${b},'Site',array['instagram'])`;
    await sql`insert into crm_label(organization_id,id,name,category,color)values(${org},${label},'Site','Serviço',0)`;
  });
  afterAll(async () => {
    const sql = getSql();
    await sql`delete from organization where id in (${org},${other})`;
    await sql`delete from "user" where id=${user}`;
  });
  it("valida organização, origem, papéis e limites antes de salvar a seleção", async () => {
    expect(
      (await post({ op: "create", name: "Indevida", ids: [a, foreign] }))
        .status,
    ).toBe(404);
    expect(
      (await post({ op: "create", name: "Indevida" }, "https://other.example"))
        .status,
    ).toBe(403);
    expect(
      (await post({ op: "create", name: "Indevida", ids: Array(101).fill(a) }))
        .status,
    ).toBe(422);
    auth.mockResolvedValueOnce({
      ...session,
      role: "member",
      access: {
        memberId: member,
        confidential: false,
        policy: {
          scope: "all",
          triage: true,
          modules: { prospecting: "read" },
          actions: [],
        },
      },
    });
    expect((await post({ op: "create", name: "Indevida" })).status).toBe(403);
    expect(
      (await (await GET(new Request(base + "/api/prospecting/lists"))).json())
        .lists,
    ).toHaveLength(0);
  });
  it("cria, edita, filtra, retira, arquiva e restaura com as mesmas empresas", async () => {
    const created = await post({
      op: "create",
      name: "Minha lista",
      ids: [a, a],
    });
    expect(created.status).toBe(200);
    const { id } = await created.json();
    expect((await post({ op: "create", name: "MINHA LISTA" })).status).toBe(
      409,
    );
    expect((await post({ op: "rename", id, name: "Comercial" })).status).toBe(
      200,
    );
    expect(
      await (await post({ op: "list", id, ids: [a, b], remove: false })).json(),
    ).toMatchObject({ changed: 1 });
    const params = { page: 1, listId: id, source: "instagram" };
    expect((await listCompanies(org, params)).total).toBe(2);
    expect((await listCompanies(org, { ...params, first: true })).total).toBe(
      1,
    );
    expect(
      (await post({ op: "list", id, ids: [a], remove: true })).status,
    ).toBe(200);
    expect((await post({ op: "archive", id, archived: true })).status).toBe(
      200,
    );
    expect(
      (await post({ op: "list", id, ids: [a], remove: false })).status,
    ).toBe(409);
    expect((await post({ op: "archive", id, archived: false })).status).toBe(
      200,
    );
    expect(
      (await (await GET(new Request(base + "/api/prospecting/lists"))).json())
        .lists[0],
    ).toMatchObject({
      total: 1,
      name: "Comercial",
    });
  });
  it("etiqueta uma vez, filtra fichas e mostra o total de empresas sem multiplicar por fonte", async () => {
    const cmd = { op: "labels", ids: [b], labels: [label] };
    expect(await (await post(cmd)).json()).toMatchObject({ changed: 1 });
    expect(await (await post(cmd)).json()).toMatchObject({ changed: 0 });
    expect((await listCompanies(org, { page: 1, labelId: label })).total).toBe(
      1,
    );
    const data = await (
      await overview(new Request(base + "/api/prospecting/overview"))
    ).json();
    expect(data.inventory.total).toBe(2);
    expect(data.origins).toEqual([
      { source: "instagram", n: 2 },
      { source: "maps", n: 1 },
    ]);
  });
});
