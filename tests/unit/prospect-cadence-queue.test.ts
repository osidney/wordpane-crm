import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import {
  dailyQueue,
  progressQueue,
  queueQuery,
  queueAction,
} from "@/server/prospecting/cadence-queue";
import { getSql } from "@/lib/db";

it("não permite pular várias etapas, enviar mensagem ou alterar outro campo", () => {
  expect(
    queueAction.safeParse({
      id: randomUUID(),
      revision: 3,
      status: "done",
      send: true,
    }).success,
  ).toBe(false);
  expect(
    queueAction.safeParse({ id: randomUUID(), revision: -1, status: "skipped" })
      .success,
  ).toBe(false);
  expect(queueQuery.safeParse({ page: 0 }).success).toBe(false);
  expect(queueQuery.parse({})).toEqual({ page: 1, owner: "", period: "today" });
});

const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
it.runIf(
  ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname === "/qa_prospect_cadence",
)(
  "ordena a próxima etapa de cada empresa, respeita o vendedor, a interrupção e a revisão",
  async () => {
    const sql = getSql(),
      org = randomUUID(),
      other = randomUUID(),
      user = randomUUID(),
      owner = randomUUID(),
      id = randomUUID();
    const steps = JSON.stringify(
      [-1, 2].map((day) => ({
        due: new Date(Date.now() + day * 86400000).toISOString(),
        status: "planned",
        channel: "email",
        action: "Revisar proposta",
      })),
    );
    const list = (period: string, opts: object = {}) =>
      dailyQueue(
        org,
        "America/Sao_Paulo",
        queueQuery.parse({ period, ...opts }),
      );
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org}),(${other},'Outro',${other})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.test"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${owner},${user},${org},'member')`;
      await sql`insert into prospect_company(id,organization_id,name,cadence_owner,cadence_steps,cadence_started_at) values(${id},${org},'QA',${owner},${steps}::text::jsonb,now())`;
      await sql`insert into prospect_company(organization_id,name,cadence_steps,cadence_started_at) select ${org},'QA',${steps}::text::jsonb,now() from generate_series(1,10)`;
      expect((await list("today")).items).toHaveLength(10);
      expect((await list("late", { page: 2 })).items).toHaveLength(1);
      expect((await list("late", { owner })).items).toMatchObject([
        { id, position: 1, total: 2 },
      ]);
      expect((await list("future")).total).toBe(0);
      const action = { id, revision: 0, status: "done" as const };
      await expect(progressQueue(other, user, true, action)).rejects.toThrow(
        "não encontrada",
      );
      await expect(
        progressQueue(org, randomUUID(), false, action),
      ).rejects.toThrow("responsável");
      const results = await Promise.allSettled([
        progressQueue(org, user, false, action),
        progressQueue(org, user, false, action),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((await list("future")).items).toMatchObject([
        { id, position: 2, revision: 1 },
      ]);
      await sql`update prospect_company set status='discarded' where id=${id}`;
      expect((await list("stopped")).items).toMatchObject([
        { id, reason: "Empresa descartada" },
      ]);
      expect((await list("all", { owner })).total).toBe(0);
      const skip = { id, revision: 1, status: "skipped" as const };
      await expect(progressQueue(org, user, false, skip)).rejects.toThrow(
        "interrompida",
      );
      await sql`update prospect_company set status='new' where id=${id}`;
      expect(await progressQueue(org, user, true, skip)).toMatchObject({
        revision: 2,
      });
      expect((await list("all", { owner })).total).toBe(0);
    } finally {
      await sql`delete from organization where id in (${org},${other})`;
      await sql`delete from "user" where id=${user}`;
    }
  },
);
