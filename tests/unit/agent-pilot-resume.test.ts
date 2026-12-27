// Executado pelo scripts/agent-pilot.mjs em processo novo, com dados sintéticos.
import { expect, it, vi } from "vitest";
import postgres from "postgres";
import { processTeamWaits } from "@/server/ai/team-wait";
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/uazapi/settings", () => ({ uazEnabled: () => true }));

const org = process.env.AGENT_RESUME_ORG;
it.skipIf(!org)(
  "recupera uma espera reservada pelo processo anterior sem enviar mensagens",
  async () => {
    const url = process.env.AGENT_TEST_DB;
    if (!org || !url || new URL(url).hostname !== "127.0.0.1")
      throw Error("Piloto local obrigatório.");
    const pg = postgres(url, { max: 4 });
    const db = globalThis as typeof globalThis & { __wordpanecrmSql?: typeof pg };
    db.__wordpanecrmSql = pg;
    try {
      const rows =
        await pg`update agent_wait set checked_at=now()-interval '46 seconds' where organization_id=${org} and state='waiting' and due_at<now() returning turn_id`;
      expect(rows).toHaveLength(1);
      await Promise.all([processTeamWaits(), processTeamWaits()]);
      await processTeamWaits();
      const waits =
        await pg`select state,turn_id from agent_wait where organization_id=${org}`;
      expect([...waits]).toEqual([
        { state: "review", turn_id: rows[0]!.turn_id },
      ]);
      expect(
        await pg`select id from message where organization_id=${org} and direction='out'`,
      ).toHaveLength(0);
    } finally {
      delete db.__wordpanecrmSql;
      await pg.end();
    }
  },
);
