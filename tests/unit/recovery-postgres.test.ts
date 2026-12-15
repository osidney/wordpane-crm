import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import postgres from "postgres";
import { processFollowups, followupCommand } from "@/server/followup/service";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/server/inbox/send", () => ({
  sendText: send,
  SendError: class extends Error {},
}));
vi.mock("@/lib/ai", () => ({ chatJson: send }));
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "cria um retorno por evento e interrompe a sequência ao assumir a conversa",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Exige banco local descartável.");
    const pg = postgres(url, { max: 3 });
    const db = globalThis as typeof globalThis & { __voceroSql?: typeof pg };
    db.__voceroSql = pg;
    const org = crypto.randomUUID(),
      id = crypto.randomUUID(),
      user = crypto.randomUUID();
    try {
      await pg`insert into organization(id,name) values(${org},'Recuperação')`;
      await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
      await pg`insert into member(id,organization_id,user_id,role) values(${user},${org},${user},'owner')`;
      await pg`insert into settings_module(organization_id,module) values(${org},'followup')`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${id},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id,assignee_id) values(${id},${org},${id},${user})`;
      await pg`insert into pipeline_stage(id,organization_id,name,position,kind) values(${id},${org},'Proposta',1,'open')`;
      await pg`insert into lead(id,organization_id,contact_id,stage_id) values(${id},${org},${id},${id})`;
      await followupCommand(
        { organizationId: org, userId: user, role: "owner" },
        {
          op: "rule",
          stage: id,
          title: "Proposta",
          steps: [
            { mode: "manual", hours: 24 },
            { mode: "review", hours: 48 },
          ],
        },
      );
      const repair = readFileSync("drizzle/0160_recovery_steps.sql", "utf8");
      await pg`update followup_rule set steps=to_jsonb(steps::text) where organization_id=${org}`;
      await pg.unsafe(repair);
      await pg`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_id,to_stage_name,to_stage_kind,occurred_at) values(${id},${org},${id},${id},${id},'Proposta','open',now())`;
      const runs = async () =>
        Array.from(
          await pg`select state from followup_run where organization_id=${org}`,
        );
      await Promise.all([processFollowups(), processFollowups()]);
      expect(await runs()).toEqual([{ state: "pending" }]);
      await pg`update followup_run set steps=to_jsonb(steps::text) where organization_id=${org}`;
      await pg.unsafe(repair);
      expect(
        (
          await pg`select jsonb_typeof(steps) kind from followup_run where organization_id=${org}`
        )[0]?.kind,
      ).toBe("array");
      await pg`update followup_run set due_at=now()-interval '1 hour' where organization_id=${org}`;
      await processFollowups();
      expect(await runs()).toEqual([{ state: "action" }]);
      await pg`update conversation set handoff_at=now() where organization_id=${org} and id=${id}`;
      await processFollowups();
      expect(await runs()).toEqual([{ state: "stopped" }]);
      expect(send).not.toHaveBeenCalled();
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
      delete db.__voceroSql;
      await pg.end();
    }
  },
);
