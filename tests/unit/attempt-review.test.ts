import { it, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import {
  attemptReview,
  attemptMetrics,
} from "@/server/prospecting/attempt-review";
import { reviewSchema } from "@/lib/attempt-review";

const review = {
  revision: 0,
  result: "objection",
  objection: "price",
  agent: null,
  finalCents: 0,
} as const;
it("distingue tarifa pendente, custo zero e objeção inválida", () => {
  expect(reviewSchema.parse(review).finalCents).toBe(0);
  expect(
    reviewSchema.parse({ ...review, finalCents: null }).finalCents,
  ).toBeNull();
  for (const patch of [
    { result: "answered" },
    { objection: null },
    { finalCents: -1 },
    { organization: "other" },
  ])
    expect(reviewSchema.safeParse({ ...review, ...patch }).success).toBe(false);
});
const url = new URL(process.env.DATABASE_URL || "postgres://localhost/test");
it.runIf(
  url.hostname === "127.0.0.1" && url.pathname === "/qa_prospect_cadence",
)(
  "isola revisões e atribui uma venda ao último atendimento elegível",
  async () => {
    const sql = getSql(),
      org = randomUUID(),
      user = randomUUID(),
      id = randomUUID(),
      late = randomUUID();
    await sql`insert into organization(id,name,slug) values(${org},'QA',${org})`;
    try {
      await sql`insert into "user"(id,name,email) values(${user},'Vendedor',${user + "@example.test"})`;
      await sql`insert into member(id,user_id,organization_id,role) values(${user},${user},${org},'owner')`;
      await sql`insert into contact(id,organization_id,name,wa_identity) values(${id},${org},'Teste',${id})`;
      await sql`insert into sales_funnel(id,organization_id,name) values(${id},${org},'Teste')`;
      await sql`insert into pipeline_stage(id,organization_id,name,position,kind,funnel_id) values(${id},${org},'Ganha',1,'won',${id})`;
      await sql`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${id})`;
      await sql`insert into prospect_company(id,organization_id,name,lead_id,phone) values(${id},${org},'Teste',${id},'5511987654321')`;
      await sql`insert into prospect_cadence_execution(id,organization_id,company_id,started_at,due,channel,actor,created_at)
values(${id},${org},${id},now(),now(),'call',${user},now()-interval '2 days'),(${late},${org},${id},now(),now()+interval '1 day','call',${user},now()-interval '1 day')`;
      await expect(
        attemptReview(org, user, false, id, review),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        attemptReview(randomUUID(), user, true, id, review),
      ).rejects.toMatchObject({ status: 404 });
      await attemptReview(org, user, true, id, review);
      await expect(
        attemptReview(org, user, true, id, review),
      ).rejects.toMatchObject({ status: 409 });
      await attemptReview(org, user, true, late, {
        ...review,
        finalCents: null,
      });
      await sql`insert into prospect_cadence_refusal(organization_id,channel,destination,source) values(${org},'call','5511987654321','manual')`;
      await sql`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_name,to_stage_kind) values(${id},${org},${id},${id},'Venda','won')`;
      expect(await attemptMetrics(org)).toMatchObject([
        {
          attempts: 2,
          answered: 2,
          objections: 2,
          sales: 1,
          refusals: 1,
          finalCents: 0,
          pending: 1,
          unknown: 1,
        },
      ]);
      await sql`update lead_stage_event set occurred_at=now()+interval '31 days' where id=${id}`;
      expect((await attemptMetrics(org))[0]?.sales).toBe(0);
      expect(await attemptMetrics(randomUUID())).toEqual([]);
    } finally {
      await sql`delete from organization where id=${org}`;
      await sql`delete from "user" where id=${user}`;
    }
  },
);
