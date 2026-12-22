import { randomUUID } from "node:crypto";
import { it, expect } from "vitest";
import { getSql } from "@/lib/db";
import { instagramReport } from "@/server/analytics/results-instagram";
const org = randomUUID(),
  actor = { organizationId: org, userId: randomUUID(), role: "owner" as const };
const period = {
  start: new Date("2026-12-10T03:00Z"),
  end: new Date("2026-12-11T03:00Z"),
};
it("nega leitura a quem não pode gerenciar automações", async () => {
  expect(
    await instagramReport({ ...actor, role: "member" }, period, ""),
  ).toBeNull();
});
it.skipIf(process.env.INSTAGRAM_RESULTS_DATABASE_QA !== "1")(
  "limita o relatório por organização, período e conta sem retornar mensagens ou tokens",
  async () => {
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe("127.0.0.1");
    const pg = getSql();
    try {
      await pg`insert into organization(id,name) values(${org},'Resultados QA')`;
      expect(await instagramReport(actor, period, "")).toBeNull();
      await pg`insert into settings_module(organization_id,module) values (${org},'instagram_automations')`;
      for (const key of ["meta:abc", "zernio:def"]) {
        const id = randomUUID();
        await pg`insert into instagram_automation(id,organization_id,connection_key,name,settings) values(${id},${org},${key},'Regra','{}')`;
        for (const date of [period.start, period.end]) {
          await pg`insert into instagram_automation_event(organization_id,connection_key,automation_id,kind,external_id,person_id,text,received_at,direct_sent_at,direct_recipient_id) values(${org},${key},${id},'comment',${randomUUID()},'123','comentário privado',${date.toISOString()},${date.toISOString()},'123')`;
        }
      }
      expect(await instagramReport(actor, period, "meta:outra")).toBeNull();
      const report = await instagramReport(actor, period, "");
      expect(report?.totals).toMatchObject({
        matched: 2,
        contacted: 2,
        replied: 0,
      });
      expect(report?.accounts.length).toBe(2);
      expect(JSON.stringify(report)).not.toContain("comentário privado");
      const selected = await instagramReport(actor, period, "meta:abc");
      expect(selected?.byRule).toHaveLength(1);
      expect(selected?.totals).toMatchObject({ matched: 1, contacted: 1 });
    } finally {
      await pg`delete from organization where id=${org}`;
    }
  },
);
