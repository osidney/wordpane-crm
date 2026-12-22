// TASK_FLOW_TEST_POSTGRES=1 pnpm exec vitest run tests/unit/task-flows.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { expect, it, vi } from "vitest";
import { runFlow } from "@/server/task-flows/worker";
import { sharedProgress } from "@/server/task-flows/store";
import { flowPanel, editFlow } from "@/server/task-flows/actions";
import { triggers, type Trigger } from "@/components/task-flows/kinds";
vi.mock("@/lib/auth/session", () => ({
  getSessionOrNull: async () => ({
    userId: "u",
    organizationId: "org",
    role: "owner",
  }),
}));
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", async (orig) => ({
  ...(await orig<typeof import("@/lib/db")>()),
  getSql: () => db,
  getDb: () => drizzle(db),
}));

it.runIf(process.env.TASK_FLOW_TEST_POSTGRES === "1")(
  "valida regras e progresso do portal no Postgres local isolado",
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
      for (const [table, tag] of [
        ["commerce_contract", "0183_commerce"],
        ["fiscal_invoice", "0184_fiscal"],
        ["task_flow", "0187_task_flows"],
      ] as const) {
        if (!(await db`select to_regclass(${table}) as name`)[0]?.name)
          await db.unsafe(readFileSync("drizzle/" + tag + ".sql", "utf8"));
      }
      await db`insert into organization(id,name) values ('org','Demo'),('other','Outra')`;
      await db`insert into "user"(id,email,name) values ('u','pwa@example.invalid','PWA')`;
      await db`insert into member(id,organization_id,user_id,role) values ('m','org','u','owner')`;
      await db`insert into "session"(id,token,user_id,active_organization_id,expires_at) values ('s','fake','u','org',now()+interval '1 day')`;
      await db`insert into contact(id,organization_id,wa_identity,name) values ('p','org','5511000000000','Teste')`;
      await db`insert into conversation(id,organization_id,contact_id) values ('c','org','p')`;
      await db`insert into settings_module(organization_id,module) select 'org',unnest(array['commerce','customer_portal','tasks','forms','mailbox','asaas','calendar','proposals','prospecting','projects','campaigns'])`;
      for (const trigger_kind of Object.keys(triggers) as Trigger[]) {
        if (trigger_kind === "manual") continue;
        expect(
          await editFlow("org", "m", {
            kind: "save",
            title: "Interna",
            trigger_kind,
            steps: ["Revisar", "Entregar"],
            due_days: 2,
            plan_id: null,
            stage_id: null,
          }),
        ).toEqual(trigger_kind !== "lead");
        if (trigger_kind === "lead")
          await db`insert into task_flow(organization_id,creator_id,title,trigger_kind,steps,due_days) values ('org','m','Exemplo','lead','[]',2)`;
        const model = (await flowPanel())!.models.find(
          (m) => m.trigger_kind === trigger_kind,
        )!;
        expect(
          await editFlow("org", "m", {
            kind: "enable",
            id: model.id,
            value: true,
          }),
        ).toBe(true);
        await runFlow("org", model.id);
      }
      const request = (await flowPanel())!.models.find(
        (m) => m.trigger_kind === "request",
      )!;
      await db`insert into customer_portal_request(organization_id,contact_id,title) values ('org','p','Dúvida')`;
      await Promise.all([
        runFlow("org", request.id),
        runFlow("org", request.id),
      ]);
      await runFlow("org", request.id);
      expect(await db`select id from crm_task`).toHaveLength(3);
      expect(await sharedProgress("org", "p")).toHaveLength(0);
      const task = (await flowPanel())!.runs[0]!;
      expect(
        await editFlow("org", "m", {
          kind: "share",
          id: task.id,
          label: "Meu site",
        }),
      ).toBe(true);
      expect(await sharedProgress("org", "p")).toEqual([
        { label: "Meu site", total: 2, done: 0, finished: false },
      ]);
      expect(await sharedProgress("other", "p")).toHaveLength(0);
      expect(await sharedProgress("org", "outro")).toHaveLength(0);
      await db`update crm_task set status='done',completed_at=now() where title='Revisar'`;
      expect((await sharedProgress("org", "p"))[0]?.done).toBe(1);
      await db`delete from crm_task`;
      await runFlow("org", request.id);
      expect(await db`select id from crm_task`).toHaveLength(0);
      expect(await sharedProgress("org", "p")).toHaveLength(0);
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
