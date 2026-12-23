import { it, vi, expect } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import postgres from "postgres";
import { initial } from "@/lib/autonomy";
import {
  checkAutonomy,
  reserveAutonomy,
  finishAutonomy,
} from "@/server/autonomy/gate";
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/auth/session", () => ({
  requireSession: () => ({
    organizationId: "a",
    userId: "owner",
    role: "owner",
  }),
}));
vi.mock("@/lib/auth/crm-access", () => ({ canUseModule: () => true }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
import { saveControl } from "@/app/(app)/agent/autonomia/actions";
it.runIf(process.env.AUTONOMY_POSTGRES === "1")(
  "salva com revisão, pausa e limita reservas concorrentes em banco efêmero",
  async () => {
    const docker = (...args: string[]) =>
      execFileSync("docker", args, { encoding: "utf8" }).trim();
    const password = randomUUID();
    const id = docker(
      "run",
      "--rm",
      "--pull=never",
      "-d",
      "--tmpfs",
      "/var/lib/postgresql/data",
      "-p",
      "127.0.0.1::5432",
      "-e",
      "POSTGRES_PASSWORD=" + password,
      "postgres:16-alpine",
    );
    try {
      for (let i = 0; i < 60; i++) {
        if (
          docker(
            "exec",
            id,
            "sh",
            "-c",
            "pg_isready -U postgres -h 127.0.0.1 || true",
          ).includes("accepting connections")
        )
          break;
        await sleep(250);
      }
      db = postgres({
        host: "127.0.0.1",
        username: "postgres",
        database: "postgres",
        port: Number(docker("port", id, "5432/tcp").split(":")[1]),
        password,
      });
      await db.unsafe(
        "create table organization(id text primary key);insert into organization values ('a'),('b');create table calendar_settings(organization_id text,timezone text);create table member(id text,organization_id text,user_id text,role text,team_invitation_pending boolean);insert into member values ('1','a','owner','owner',false)",
      );
      await db.unsafe(readFileSync("drizzle/0217_autonomy.sql", "utf8"));
      const x = {
        org: "a",
        area: "service" as const,
        action: "reply",
        agent: "lia",
        channel: "wa",
        reference: "one",
      };
      const config = {
        revision: 0,
        area: x.area,
        value: {
          ...initial,
          mode: "auto",
          limit: 2,
          goal: "Atender",
          actions: ["reply"],
        },
      };
      expect(await saveControl(config)).toBe("");
      expect(await saveControl(config)).toMatch(/alterou/);
      expect((await checkAutonomy(x)).allowed).toBe(true);
      const results = await Promise.all([
        reserveAutonomy(x),
        reserveAutonomy(x),
      ]);
      expect(results.filter((r) => r.allowed)).toHaveLength(1);
      await finishAutonomy(results.find((r) => r.allowed)!.ticket, "done");
      const runs = await Promise.all(
        ["two", "three", "four"].map((reference) =>
          reserveAutonomy({ ...x, reference }),
        ),
      );
      expect(runs.filter((r) => r.allowed)).toHaveLength(1);
      expect((await checkAutonomy(x)).reason).toMatch(/Limite/);
      expect(await saveControl({ revision: 1, paused: true })).toBe("");
      expect(
        (await reserveAutonomy({ ...x, area: "marketing" })).reason,
      ).toMatch(/pausada/);
      expect((await reserveAutonomy({ ...x, org: "b" })).allowed).toBe(true);
      expect(await saveControl({ revision: 2, paused: false })).toBe("");
      expect((await reserveAutonomy({ ...x, area: "marketing" })).allowed).toBe(
        true,
      );
      await db`delete from member`;
      expect(await saveControl({ revision: 3, paused: true })).toMatch(
        /proprietário/,
      );
    } finally {
      await db?.end();
      docker("rm", "-f", id);
    }
  },
  45000,
);
