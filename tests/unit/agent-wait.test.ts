import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
import { configSchema } from "@/lib/agent-team";
import {
  processTeamWaits,
  refreshWait,
  scheduleWait,
} from "@/server/ai/team-wait";
import { context, published, save } from "@/server/ai/team-store";
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => true }));
const url = process.env.AGENT_TEST_DB;

it("recusa prazo e texto inválidos antes de escrever", async () => {
  for (const minutes of [0, -1, 0.1, 43201])
    await expect(scheduleWait("", "", minutes, "Olá")).rejects.toThrow();
  await expect(scheduleWait("", "", 10, " ")).rejects.toThrow();
});
it.skipIf(!url)(
  "persiste, retoma para revisão uma única vez e cancela com intervenção, nova mensagem, pausa, perda de acesso ou mudança de versão",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Banco de teste local obrigatório.");
    const pg = postgres(url, { max: 4 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const pilot = process.env.AGENT_PILOT_ORG;
    const id = randomUUID(),
      org = pilot || randomUUID(),
      actor = randomUUID();
    let restart = false;
    let created = false;
    try {
      await pg`insert into organization(id,name) values(${org},'Teste')`;
      created = true;
      await pg`insert into "user"(id,name,email) values(${actor},'QA',${actor + "@example.invalid"})`;
      await pg`insert into member(id,organization_id,user_id,role) values(${id},${org},${actor},'owner')`;
      await pg`insert into agent_profile(id,organization_id,enabled) values(${id},${org},true)`;
      await pg`insert into contact(wa_identity,id,organization_id,name) values('4321',${id},${org},'Teste')`;
      await pg`insert into conversation(id,organization_id,contact_id) values(${id},${org},${id})`;
      await pg`insert into uazapi_credentials(organization_id,base_url,instance_id,instance_name,token_cipher,token_iv,token_tag,connected) values(${org},'https://example.invalid',${id},'Teste','x','x','x',true)`;
      const channel = (await context(org, id))!.channel;
      const team = configSchema.parse({
        enabled: true,
        agents: [
          {
            name: "Lia",
            id: "a",
            role: "Vendas",
            enabled: true,
            tone: "",
            model: "",
            knowledge: "",
            instructions: "",
            cost: 0,
            permissions: ["followup"],
          },
        ],
        links: [],
        channels: { [channel]: "auto" },
        rules: [
          {
            enabled: true,
            id: "r",
            agent: "a",
            priority: 1,
            keywords: "",
            channel: "",
            stage: "",
            funnel: "",
            from: 0,
            until: 24,
            graph: {
              entry: "t",
              nodes: [
                {
                  id: "t",
                  type: "target",
                  agent: "a",
                  waitMinutes: 60,
                  followup: "Revisar",
                },
              ],
            },
          },
        ],
      });
      expect(await save(org, actor, 0, team)).toBe(true);
      const enqueue = async () => {
        const turn = randomUUID();
        await pg`insert into message(id,organization_id,conversation_id,direction,text) values(${turn},${org},${id},'in','Olá')`;
        await pg`insert into agent_turn(id,organization_id,revision,conversation_id,message_id,agent,mode,reason,state,stage,channel,result) values(${turn},${org},1,${id},${turn},'a','auto','Teste','sending','',${channel},${pg.json({ graphRun: { ruleId: "r", agent: "a", path: ["t"], waitMinutes: 60, followup: "Revisar" } })})`;
        await Promise.all([
          scheduleWait(org, turn, 60, "Revisar"),
          scheduleWait(org, turn, 60, "Revisar"),
        ]);
        return turn;
      };
      const status = async (t: string) =>
        (
          await pg`select state from agent_wait where organization_id=${org} and turn_id=${t}`
        )[0]?.state;
      const t = await enqueue();
      await refreshWait(org, t);
      expect(await status(t)).toBe("waiting");
      await pg`update agent_wait set due_at=now()-interval '1 minute',checked_at=now()-interval '2 minutes' where organization_id=${org} and turn_id=${t}`;
      await refreshWait("wrong", t);
      expect(await status(t)).toBe("waiting");
      if (pilot) {
        // Simula uma interrupção logo após a reserva. Só o piloto descartável
        // transfere a fixture ao segundo processo de teste.
        await pg`update agent_wait set checked_at=now() where organization_id=${org} and turn_id=${t}`;
        await processTeamWaits();
        expect(await status(t)).toBe("waiting");
        restart = true;
        return;
      }
      await Promise.all([processTeamWaits(), processTeamWaits()]);
      expect(await status(t)).toBe("review");
      await scheduleWait(org, t, 60, "Revisar");
      expect(await status(t)).toBe("review");
      const t2 = await enqueue();
      expect(await refreshWait(org, t)).toBe("cancelled");
      await pg`update conversation set handoff_at=now() where id=${id}`;
      expect(await refreshWait(org, t2)).toBe("cancelled");
      await pg`update conversation set handoff_at=null where id=${id}`;
      const t3 = await enqueue();
      await pg`update contact set ai_paused=true where id=${id}`;
      expect(await refreshWait(org, t3)).toBe("cancelled");
      await pg`update contact set ai_paused=false where id=${id}`;
      const t4 = await enqueue();
      await pg`update member set role='member' where id=${id}`;
      expect(await refreshWait(org, t4)).toBe("cancelled");
      await pg`update member set role='owner' where id=${id}`;
      const t5 = await enqueue();
      const previous = structuredClone(team);
      delete previous.rules[0]!.graph;
      expect(await save(org, actor, 1, previous)).toBe(true);
      expect((await published(org)).config.rules[0]?.graph).toBeUndefined();
      expect(await refreshWait(org, t5)).toBe("cancelled");
      const restored = await published(org, 1);
      expect(await save(org, actor, 2, restored.config)).toBe(true);
      expect((await published(org)).config.rules[0]?.graph).toEqual(
        team.rules[0]?.graph,
      );
      expect(await save(org, actor, 2, previous)).toBe(false);
      await processTeamWaits();
      expect(await status(t5)).toBe("cancelled");
      expect((await published(org, 2)).config.rules[0]?.graph).toBeUndefined();
      expect(
        await pg`select id from message where organization_id=${org} and direction='out'`,
      ).toHaveLength(0);
    } finally {
      if (created && !restart) {
        await pg`delete from organization where id=${org}`;
        await pg`delete from "user" where id=${actor}`;
      }
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
  15000,
);
