import { expect, it, vi } from "vitest";
import postgres from "postgres";
import {
  defaultSupervisor,
  supervisorConfigSchema,
  inScope,
} from "@/lib/supervisor-config";
import {
  processSupervisor,
  supervisorStatus,
  shouldPause,
  saveSupervisor,
} from "@/server/ai/supervisor-queue";
const audit = vi.hoisted(() => vi.fn());
vi.mock("@/server/ai/supervisor-audit", () => ({ auditTurn: audit }));
vi.mock("@/server/ai/team-store", () => ({
  accounts: async () => [{ id: "wa", allowed: true }],
  published: async () => ({
    config: {
      enabled: true,
      agents: [{ enabled: true, id: "a" }],
      channels: { wa: "auto" },
    },
  }),
}));
const policy = {
  ...defaultSupervisor,
  enabled: true,
  pause: true,
  agents: ["a"],
  channels: ["wa"],
  sample: 100,
  cost: 0.125,
  dailyBudget: 0.25,
};
it("exige ativação explícita e valores compatíveis com a reserva", () => {
  expect(inScope(defaultSupervisor, "wa", "a")).toBe(false);
  expect(inScope(policy, "ig", "a")).toBe(false);
  expect(inScope(policy, "wa", "b")).toBe(false);
  expect(supervisorConfigSchema.safeParse(policy).success).toBe(true);
  for (const patch of [
    { sample: 0 },
    { sample: 101 },
    { dailyLimit: 0 },
    { agents: [] },
    { channels: [] },
    { dailyBudget: 0.1 },
    { cost: 0.000001 },
  ]) {
    expect(
      supervisorConfigSchema.safeParse({ ...policy, ...patch }).success,
    ).toBe(false);
  }
});
const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "agenda, deduplica e retoma sem ultrapassar o teto em PostgreSQL",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Exige banco local descartável");
    const pg = postgres(url, { max: 4 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    const org = crypto.randomUUID(),
      thread = crypto.randomUUID();
    db.__wordpanecrmSql = pg;
    try {
      await pg`insert into organization(id,name) values(${org},'Teste')`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('1234',${thread},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${thread},${org},${thread})`;
      async function add(channel = "wa") {
        const mid = crypto.randomUUID();
        await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${mid},${org},${thread},'in','Olá')`;
        await pg`insert into agent_turn(id,organization_id,revision,conversation_id,message_id,agent,mode,reason,state,stage,channel) values(${mid},${org},1,${thread},${mid},'a','auto','Teste','sent','',${channel})`;
        await pg`update agent_turn set state='sent' where organization_id=${org} and id=${mid}`;
        return mid;
      }
      const advance = async () => {
        await pg`update supervisor_config set available_at=now() where organization_id=${org}`;
        await pg`update supervisor_queue set ready_at=now() where organization_id=${org}`;
      };
      await add();
      expect(await saveSupervisor(org, 0, policy)).toBe(true);
      expect(await saveSupervisor(org, 0, policy)).toBe(false);
      expect(await shouldPause(org, "wa", "a")).toBe(true);
      expect(await shouldPause(crypto.randomUUID(), "wa", "a")).toBe(false);
      await add("ig");
      const id = await add();
      expect((await supervisorStatus(org)).stats.waiting).toBe(1);
      audit.mockRejectedValueOnce(Error("429"));
      await Promise.all([processSupervisor(), processSupervisor()]);
      expect(audit).toHaveBeenCalledTimes(1);
      expect(audit).toHaveBeenCalledWith(org, id, true);
      await processSupervisor();
      expect(audit).toHaveBeenCalledTimes(1);
      await advance();
      await processSupervisor();
      await add();
      await advance();
      await processSupervisor();
      expect((await supervisorStatus(org)).stats).toEqual({
        waiting: 1,
        failed: 0,
        done: 1,
        spent: 0.25,
        used: 2,
      });
      expect(audit).toHaveBeenCalledTimes(2);
      await pg`update supervisor_config set usage_day='' where organization_id=${org}`;
      await processSupervisor();
      expect((await supervisorStatus(org)).stats.done).toBe(2);
      await add();
      await saveSupervisor(org, 1, { ...policy, enabled: false, channels: [] });
      expect((await supervisorStatus(org)).stats.waiting).toBe(0);
    } finally {
      await pg`delete from organization where id=${org}`;
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
