import { expect, it, vi } from "vitest";
import postgres from "postgres";
import {
  reserveUsage,
  finishUsage,
  monthlySpend,
} from "@/server/ai/team-budget";
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));

const url = process.env.AGENT_TEST_DB;
it.skipIf(!url)(
  "serializa reservas, reconcilia uma vez e aplica limites por organização, canal e perfil",
  async () => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Somente teste local");
    const pg = postgres(url),
      db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    const org = crypto.randomUUID(),
      other = crypto.randomUUID();
    const item = {
      org,
      id: "a",
      agent: "ana",
      channel: "wa",
      provider: "fake",
      model: "model",
      estimate: 6,
      kind: "test",
    };
    try {
      await pg`insert into organization(id,name) values(${org},'Teste'),(${other},'Outro')`;
      await pg`insert into agent_finance(organization_id,settings) values(${org},'{"company":10,"channels":{"ig":1}}'::jsonb)`;
      const reservations = await Promise.all(
        ["a", "b"].map((id) => reserveUsage({ ...item, id })),
      );
      expect(reservations.filter(Boolean)).toHaveLength(1);
      const winner = { ...item, id: reservations[0] ? "a" : "b" };
      expect(await reserveUsage({ ...winner, estimate: 1 })).toBe(false);
      expect(await reserveUsage({ ...winner, org: other })).toBe(true);
      expect(await monthlySpend(org)).toEqual({ ana: 6 });
      const finished = {
        ...winner,
        input: 10,
        output: 20,
        cost: 2,
        failed: false,
      };
      await finishUsage(finished);
      await finishUsage({ ...finished, cost: 0 });
      expect(await monthlySpend(org, "ana")).toEqual({ ana: 2 });
      expect(await reserveUsage({ ...item, id: "agent", limit: 7 })).toBe(
        false,
      );
      expect(
        await reserveUsage({ ...item, id: "channel", channel: "ig" }),
      ).toBe(false);
      expect(
        await reserveUsage({
          ...item,
          id: "company",
          agent: "bia",
          estimate: 9,
        }),
      ).toBe(false);
      expect(await reserveUsage({ ...item, id: "unknown", estimate: 0 })).toBe(
        false,
      );
      expect(await reserveUsage({ ...item, id: "failed", estimate: 8 })).toBe(
        true,
      );
      await finishUsage({ ...finished, id: "failed", cost: 0, failed: true });
      expect(await monthlySpend(org)).toEqual({ ana: 2 });
      expect(await reserveUsage({ ...item, id: "pending", estimate: 8 })).toBe(
        true,
      );
      await finishUsage({ ...finished, id: "pending", cost: null });
      expect(await monthlySpend(org)).toEqual({ ana: 10 });
      expect(
        await reserveUsage({ ...item, id: "blocked", estimate: 0.01 }),
      ).toBe(false);
      await pg`update agent_usage set created_at=date_trunc('month',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' - interval '1 second' where organization_id=${org}`;
      expect(await monthlySpend(org)).toEqual({});
      expect(await reserveUsage({ ...item, id: "new" })).toBe(true);
      await pg`update agent_finance set settings=settings||'{"reserve":3}'::jsonb where organization_id=${org}`;
      expect(await reserveUsage({ ...item, id: "fallback", estimate: 0 })).toBe(
        true,
      );
      expect(
        await reserveUsage({
          ...item,
          id: "ocr",
          kind: "ocr",
          provider: "local",
          estimate: 0,
        }),
      ).toBe(true);
      expect(await monthlySpend(org)).toEqual({ ana: 9 });
    } finally {
      await pg`delete from organization where id in (${org},${other})`;
      await pg.end();
      delete db.__wordpanecrmSql;
    }
  },
);
