import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { defaults, forecast, reached } from "@/lib/agent-finance";
import {
  saveFinance,
  report,
  financeNotices,
  dismissFinance,
} from "@/server/ai/finance";
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/ai/team-store", () => ({
  accounts: async () => [{ id: "wa", name: "WhatsApp" }],
  published: async () => ({
    config: {
      agents: [{ id: "ana", name: "Ana", policy: { monthlyBudget: 100 } }],
    },
  }),
}));

it("projeta somente valores conhecidos, inclusive no ano bissexto", () => {
  const row = {
    agent: "ana",
    channel: "wa",
    amount: 10,
    pending: 5,
    known: 1,
    count: 3,
  };
  expect(forecast([row], "2024-02-10")).toMatchObject({
    projection: 29,
    coverage: 33,
    pending: 5,
  });
  expect(
    forecast([{ ...row, amount: 0, known: 0 }], "2026-02-10"),
  ).toMatchObject({ projection: null, coverage: 0 });
  expect(forecast([], "2026-12-14")).toMatchObject({
    projection: null,
    coverage: null,
  });
});
it("avisa ao atingir a faixa, sem repetir percentuais ou usar limite desativado", () => {
  const levels = [80, 100, 80];
  expect(reached(79, 100, levels)).toEqual([]);
  expect(reached(80, 100, levels)).toEqual([80]);
  expect(reached(100, 100, levels)).toEqual([80, 100]);
  expect(reached(100, 0, levels)).toEqual([]);
});

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "salva por revisão e entrega cada alerta uma vez a cada proprietário escolhido",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Somente teste local");
    const pg = postgres(url),
      db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const org = crypto.randomUUID(),
      users = Array.from({ length: 4 }, () => crypto.randomUUID());
    const session = (i: number) => ({
      role: i === 3 ? "member" : "owner",
      organizationId: org,
      userId: users[i]!,
    });
    try {
      await pg`insert into organization(id,name) values(${org},'Teste')`;
      for (const [i, user] of users.entries()) {
        await pg`insert into "user"(id,name,email) values(${user},'QA',${user + "@example.invalid"})`;
        await pg`insert into member(id,user_id,organization_id,role) values(${"m" + user},${user},${org},${session(i).role})`;
      }
      const config = {
        ...defaults,
        company: 100,
        channels: { wa: 80 },
        recipients: users.slice(0, 2).map((u) => "m" + u),
      };
      expect(
        await saveFinance(org, 0, { ...config, recipients: ["m" + users[3]] }),
      ).toBe(false);
      expect(await saveFinance(org, 0, config)).toBe(true);
      expect(await saveFinance(org, 0, config)).toBe(false);
      expect(await saveFinance(org, 1, { ...config, reserve: 7 })).toBe(true);
      expect(await saveFinance(org, 1, config)).toBe(false);
      await pg`insert into agent_usage(organization_id,id,agent,channel,kind,provider,model,estimate,cost,state) values
 (${org},'a','ana','wa','test','fake','mock',75,75,'done'),
 (${org},'b','ana','wa','test','fake','mock',5,null,'reserved')`;
      expect(await report(org)).toMatchObject({
        revision: 2,
        settings: { reserve: 7 },
        summary: { amount: 75, pending: 5, coverage: 50 },
      });
      expect(await financeNotices(session(0))).toHaveLength(0);
      await Promise.all([report(org, true), report(org, true)]);
      const notices = await financeNotices(session(0));
      expect(notices.map((n) => n.contact).sort()).toEqual([
        "Ana",
        "Empresa",
        "WhatsApp",
        "WhatsApp",
      ]);
      expect(await financeNotices(session(2))).toHaveLength(0);
      expect(await financeNotices(session(3))).toHaveLength(0);
      const id = notices[0]!.id;
      await dismissFinance(session(0), id);
      await dismissFinance(session(0), id);
      await report(org, true);
      expect(await financeNotices(session(0))).toHaveLength(3);
      expect(await financeNotices(session(1))).toHaveLength(4);
    } finally {
      await pg`delete from organization where id=${org}`;
      await pg`delete from "user" where id in ${pg(users)}`;
      await pg.end();
      delete db.__wordpanecrmSql;
    }
  },
);
