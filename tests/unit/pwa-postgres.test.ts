// PWA_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/pwa-postgres.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { pushReminders } from "@/server/push/reminders";
import { expect, it, vi } from "vitest";
import {
  registration,
  notifyInbox,
  preference,
  preferences,
  notifyEvent,
} from "@/server/push/web";

const send = vi.hoisted(() => vi.fn());
vi.mock("web-push", () => ({ default: { sendNotification: send } }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    APP_BASE_URL: "http://127.0.0.1:3220",
    ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64"),
  }),
}));
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db, getDb: () => drizzle(db) }));

it.runIf(process.env.PWA_TEST_POSTGRES === "1")(
  "valida inscrição Web Push, acesso e revogação no Postgres local isolado",
  async () => {
    const docker = (...args: string[]) =>
      execFileSync("docker", args, {
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      }).trim();
    const schema = docker(
      "exec",
      "wordpane-crm-local-postgres-1",
      "pg_dump",
      "-U",
      "postgres",
      "--schema-only",
      "--no-owner",
      "--no-privileges",
      "wordpane",
    );
    const password = randomBytes(32).toString("hex");
    const id = docker(
      "run",
      "--rm",
      "--pull=never",
      "-d",
      "-e",
      "POSTGRES_PASSWORD=" + password,
      "--tmpfs",
      "/var/lib/postgresql/data",
      "-p",
      "127.0.0.1::5432",
      "postgres:16-alpine",
    );
    try {
      for (let n = 0; n < 50; n++) {
        if (
          docker(
            "exec",
            id,
            "sh",
            "-c",
            "pg_isready -h 127.0.0.1 -U postgres || true",
          ).includes("accepting connections")
        )
          break;
        await wait(250);
      }
      execFileSync(
        "docker",
        [
          "exec",
          "-i",
          id,
          "psql",
          "-q",
          "-v",
          "ON_ERROR_STOP=1",
          "-U",
          "postgres",
        ],
        {
          input:
            schema.replace("'search_path', ''", "'search_path', 'public'") +
            "\n",
        },
      );
      const port = Number(docker("port", id, "5432/tcp").split(":")[1]);
      expect(port).toBeGreaterThan(0);
      db = postgres({
        host: "127.0.0.1",
        port,
        user: "postgres",
        database: "postgres",
        password,
      });
      const [migrated] =
        await db`select to_regclass('pwa_delivery') as table_name`;
      if (!migrated?.table_name)
        await db.unsafe(readFileSync("drizzle/0182_pwa_topics.sql", "utf8"));
      await db`insert into organization(id,name) values ('org','Demo'),('other','Outra')`;
      await db`insert into "user"(id,email,name) values ('u','pwa@example.invalid','PWA')`;
      await db`insert into member(id,organization_id,user_id,role) values ('m','org','u','member')`;
      await db`insert into "session"(id,token,user_id,active_organization_id,expires_at) values ('s','fake','u','org',now()+interval '1 day')`;
      await db`insert into contact(id,organization_id,wa_identity,name) values ('p','org','5511000000000','Teste')`;
      await db`insert into conversation(id,organization_id,contact_id) values ('c','org','p')`;
      const key = "B" + "A".repeat(86);
      vi.stubEnv("PWA_PUSH", "on");
      vi.stubEnv("PWA_VAPID_PUBLIC_KEY", key);
      vi.stubEnv("PWA_VAPID_PRIVATE_KEY", "x".repeat(43));
      vi.stubEnv("PWA_VAPID_SUBJECT", "mailto:test@example.org");
      const input = preference.parse({
        enabled: true,
        subscription: {
          endpoint: "https://fcm.googleapis.com/test",
          keys: { auth: "a".repeat(22), p256dh: key },
        },
      });
      const signup = () => registration("org", "u", "s", key, input);
      expect(await registration("other", "u", "s", key, input)).toBe(false);
      expect(await signup()).toBe(true);
      expect(await signup()).toBe(true);
      const rows = await db`select encrypted_subscription from pwa_push`;
      expect(rows).toHaveLength(1);
      expect(rows[0]!.encrypted_subscription).not.toContain("googleapis");
      await notifyInbox("org", "c");
      expect(send).toHaveBeenCalledTimes(1);
      await db`update member set crm_policy='{"scope":"all","triage":true,"modules":{"inbox":"none"},"actions":[]}' where id='m'`;
      await notifyInbox("org", "c");
      expect(send).toHaveBeenCalledTimes(1);
      expect(await registration("org", "u", "s", key, { enabled: false })).toBe(
        false,
      );
      expect(await registration("org", "u", "s", key)).toBe(false);
      await db`update member set crm_policy=null where id='m'`;
      await notifyInbox("org", "c");
      expect(send).toHaveBeenCalledTimes(1);
      expect(await signup()).toBe(true);
      drizzle(db);
      const viewer = { organizationId: "org", userId: "u", role: "member" };
      expect((await preferences(viewer)).topics).toEqual(["inbox"]);
      await preferences(viewer, ["leads", "tasks", "calendar", "sla"]);
      await notifyInbox("org", "c");
      await notifyEvent("org", "leads", "test", async () => true, new Date(0));
      await notifyEvent("org", "tasks", "test", async () => false);
      expect(send).toHaveBeenCalledTimes(1);
      for (const type of ["leads", "tasks", "calendar", "sla"] as const) {
        await Promise.all(
          [1, 2].map(() => notifyEvent("org", type, "same", async () => true)),
        );
      }
      expect(send).toHaveBeenCalledTimes(5);
      vi.stubEnv("AGENDA", "on");
      await db`update pwa_push set updated_at=now()-interval '30 minutes'`;
      await db`insert into settings_module(organization_id,module) values ('org','tasks'),('org','sla') on conflict do nothing`;
      await db`insert into crm_task(organization_id,assignee_id,title,request_id,request_hash,due_at,reminder_minutes) values ('org','m','Demo',gen_random_uuid(),'demo',now()+interval '4 minutes',5)`;
      await db`insert into booking(id,organization_id,scheduled_at,duration_minutes,creator_user_id) values ('b','org',now()+interval '14 minutes',30,'u')`;
      await db`update conversation set assignee_id='m',last_inbound_at=now()-interval '16 minutes' where id='c'`;
      await db`insert into message(id,organization_id,conversation_id,direction,created_at) values ('i','org','c','in',now()-interval '16 minutes')`;
      await db`insert into pipeline_stage(id,organization_id,name,position) values ('st','org','Novo',0)`;
      await db`insert into lead(id,organization_id,contact_id,stage_id) values ('l','org','p','st')`;
      await pushReminders();
      await pushReminders();
      expect(
        send.mock.calls
          .slice(5)
          .map((call) => JSON.parse(call[1]).type)
          .sort(),
      ).toEqual(["calendar", "leads", "sla", "tasks"]);
      expect((await preferences(viewer, [])).topics).toEqual([]);
      await db`delete from "session" where id='s'`;
      expect(await db`select 1 from pwa_push`).toHaveLength(0);
      expect(await signup()).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      try {
        await db?.end({ timeout: 1 });
      } finally {
        docker("rm", "-f", id);
      }
    }
  },
  45000,
);
