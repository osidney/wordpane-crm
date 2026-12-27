import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import postgres from "postgres";
import { recoveryResults } from "@/server/followup/recovery-results";
import { save } from "@/server/ai/team-store";
import { configSchema } from "@/lib/agent-team";
import {
  processFollowups,
  followupCommand,
  previewRecovery,
} from "@/server/followup/service";

const send = vi.hoisted(() => vi.fn());
vi.mock("@/server/inbox/send", () => ({
  sendText: send,
  SendError: class extends Error {},
}));
const chat = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai", () => ({ chatJson: chat }));
vi.mock("@/server/ai/settings", () => ({
  vistaAjustesIa: async () => ({ activa: true }),
}));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => true }));
vi.mock("@/server/agenda/settings", () => ({
  DEFAULT_TIMEZONE:"UTC", getSettings: async () => ({
    timezone: "UTC",
    weeklyHours: Object.fromEntries(
      ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].map((day) => [
        day,
        [{ start: "00:00", end: "23:59" }],
      ]),
    ),
  }),
}));
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "cria um retorno por evento e interrompe a sequência ao assumir a conversa",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Exige banco local descartável.");
    const pg = postgres(url, { max: 3 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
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
      const owner = { organizationId: org, userId: user, role: "owner" };
      expect((await recoveryResults(owner))[0]).toMatchObject({
        started: 1,
        stopped: 1,
        sent: 0,
      });
      expect(
        await recoveryResults({
          ...owner,
          organizationId: crypto.randomUUID(),
        }),
      ).toHaveLength(0);
      await pg`update conversation set handoff_at=null,ai_enabled=true where organization_id=${org}`;
      await pg`insert into agent_profile(id,organization_id,enabled) values(${id},${org},true)`;
      await pg`insert into meta_credentials(id,organization_id,waba_id,phone_number_id,token_cipher,token_iv,token_tag)
         values(${id},${org},'demo',${id},'x','x','x')`;
      const anchor = crypto.randomUUID();
      await pg`insert into message(id,organization_id,conversation_id,direction,text,status,created_at)
      values(${id},${org},${id},'in','Quero uma proposta','sent',now()-interval '4 hours'),
      (${anchor},${org},${id},'out','Segue a proposta','sent',now()-interval '3 hours')`;
      const team = configSchema.parse({
        enabled: true,
        agents: [
          {
            id: "lia",
            enabled: true,
            role: "Vendas",
            name: "Lia",
            model: "modelo-qa",
            cost: 0,
            instructions: "Ofereça ajuda",
            tone: "Gentil",
            knowledge: "",
            permissions: ["history", "followup"],
            policy: { automatic: ["followup"] },
          },
        ],
        rules: [
          {
            id: "r",
            agent: "lia",
            enabled: true,
            priority: 1,
            from: 0,
            until: 24,
            channel: "",
            stage: "",
            funnel: "",
            keywords: "",
          },
        ],
        links: [],
        channels: { ["meta:" + id]: "auto" },
      });
      await save(org, user, 0, team);
      expect(await previewRecovery(owner, id)).toHaveProperty("blocked");
      await followupCommand(owner, {
        op: "permission",
        conversation: id,
        allowed: true,
      });
      const preview = await previewRecovery(owner, id);
      if ("blocked" in preview) throw Error(preview.blocked);
      expect(preview.name).toBe("Lia");
      const schedule = () =>
        followupCommand(owner, {
          op: "create",
          title: "Retomada",
          conversation: id,
          steps: [{ mode: "automatic", hours: 1 }],
          recovery: { ...preview.approval, authorized: true },
        });
      const job = await schedule();
      await expect(schedule()).rejects.toThrow(/andamento/);
      await pg`update followup_run set due_at=now()-interval '1 hour' where id=${job!.followupId}`;
      chat.mockResolvedValue({ ok: true, data: { draft: "Posso ajudar?" } });
      send.mockImplementation(async ({ beforeSend }) => {
        await beforeSend();
        return { messageId: "teste" };
      });
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date("2026-12-07T13:00:00Z"));
      await processFollowups();
      expect(chat).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({
          model: "modelo-qa",
          usageContext: expect.objectContaining({
            agent: expect.objectContaining({ id: "lia" }),
          }),
        }),
      );
      expect(send).toHaveBeenCalledOnce();
      expect((await recoveryResults(owner))[0]).toMatchObject({
        started: 2,
        stopped: 1,
        sent: 1,
        replied: 0,
        won: 0,
      });
      await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${crypto.randomUUID()},${org},${id},'in','Sim')`;
      await pg`insert into lead_stage_event(id,organization_id,lead_id,contact_id,to_stage_id,to_stage_name,to_stage_kind,occurred_at)
       values(${crypto.randomUUID()},${org},${id},${id},${id},'Ganho','won',now())`;
      expect((await recoveryResults(owner))[0]).toMatchObject({
        started: 2,
        sent: 1,
        replied: 1,
        won: 1,
      });
    } finally {
      vi.useRealTimers();
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id=${user}`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
