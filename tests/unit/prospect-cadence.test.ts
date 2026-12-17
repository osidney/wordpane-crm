import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { cadenceChecks, cadenceSchema } from "@/lib/prospect-cadence";
import { cadencePlan } from "@/server/prospecting/cadence";
import { getSql } from "@/lib/db";

const initial = {
  revision: 0,
  owner: "seller",
  steps: [
    {
      due: "2027-01-01T15:00:00.000Z",
      channel: "whatsapp",
      action: "Revisar proposta",
      status: "planned",
    },
  ],
};
it("limita o plano e rejeita disparos, horários repetidos e etapas inválidas", () => {
  expect(cadenceSchema.safeParse(initial).success).toBe(true);
  for (const patch of [
    { steps: [...initial.steps, ...initial.steps] },
    { steps: Array(13).fill(initial.steps[0]) },
    { owner: " " },
    { revision: -1 },
    { send: true },
    { steps: [{ ...initial.steps[0], channel: "sms" }] },
  ])
    expect(cadenceSchema.safeParse({ ...initial, ...patch }).success).toBe(
      false,
    );
});
it("distingue destinos, revogação e revisão manual de ligação", () => {
  const company = {
    phone: "5511999999999",
    whatsapp: "5511999999999",
    waAllowed: true,
    email: "Teste@empresa.com",
    permissions: [
      { channel: "email", destination: "teste@empresa.com", allowed: true },
    ],
    discarded: false,
  };
  expect(cadenceChecks(company)).toMatchObject({
    whatsapp: { state: "registered" },
    email: { state: "registered" },
    call: { state: "manual" },
  });
  expect(
    cadenceChecks({
      ...company,
      waAllowed: false,
      email: "outro@empresa.com",
      phone: null,
    }),
  ).toMatchObject({
    whatsapp: { state: "blocked" },
    email: { state: "blocked" },
    call: { state: "blocked" },
  });
  expect(
    Object.values(cadenceChecks({ ...company, discarded: true })).every(
      (c) => c.state === "blocked",
    ),
  ).toBe(true);
});
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
it.runIf(
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname === "/qa_prospect_cadence",
)("isola equipes e impede sobrescrita concorrente no banco", async () => {
  const sql = getSql(),
    org = randomUUID(),
    user = randomUUID(),
    owner = randomUUID(),
    id = randomUUID(),
    other = randomUUID();
  await sql`insert into organization(id,name,slug) values(${org},'QA',${org}),(${other},'Outra',${other})`;
  try {
    await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.org"})`;
    await sql`insert into member(id,user_id,organization_id,role) values(${owner},${user},${org},'owner')`;
    await sql`insert into prospect_company(id,organization_id,name) values(${id},${org},'Empresa')`;
    const update = cadenceSchema.parse({ ...initial, owner });
    await expect(cadencePlan(other, id, update)).rejects.toThrow(
      "Empresa não encontrada",
    );
    await expect(
      cadencePlan(org, id, { ...update, owner: randomUUID() }),
    ).rejects.toThrow("responsável");
    const results = await Promise.allSettled([
      cadencePlan(org, id, update),
      cadencePlan(org, id, update),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await cadencePlan(org, id)).toMatchObject({
      ...update,
      revision: 1,
    });
    expect(
      await cadencePlan(org, id, { ...update, revision: 1, steps: [] }),
    ).toMatchObject({ owner: null, steps: [], revision: 2 });
  } finally {
    await sql`delete from organization where id in (${org},${other})`;
    await sql`delete from "user" where id=${user}`;
  }
});
