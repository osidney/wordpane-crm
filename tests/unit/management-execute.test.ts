// MANAGEMENT_EXECUTE_POSTGRES=1 pnpm exec vitest run tests/unit/management-execute.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { execute, undo } from "@/server/management/execute";
import type { Finding, Effect } from "@/lib/management";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { expect, it } from "vitest";
let db: ReturnType<typeof postgres>;
it.runIf(process.env.MANAGEMENT_EXECUTE_POSTGRES === "1")(
  "valida execução, reversão, isolamento e concorrência no Postgres local isolado",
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
      await db`insert into organization(id,name) values ('org','Demo'),('other','Outra')`;
      await db`insert into "user"(id,email,name) values ('u','pwa@example.invalid','PWA')`;
      await db`insert into member(id,organization_id,user_id,role) values ('m','org','u','owner')`;
      await db`insert into "session"(id,token,user_id,active_organization_id,expires_at) values ('s','fake','u','org',now()+interval '1 day')`;
      await db`insert into contact(id,organization_id,wa_identity,name) values ('p','org','5511000000000','Teste')`;
      await db`insert into conversation(id,organization_id,contact_id) values ('c','org','p')`;
      await db`insert into settings_module(organization_id,module) select 'org',unnest(array['commerce','customer_portal','tasks','forms','mailbox','asaas','calendar','proposals','prospecting','projects','campaigns'])`;
      await db`update conversation set last_inbound_at=now() where id='c'`;
      const finding: Finding = {
        manager: "sales",
        code: "check",
        title: "Revisar",
        detail: "Checar proposta",
        href: "/pipeline",
        action: "task",
        source: "l",
        severity: 1,
      };
      const run = (props: Partial<Finding>, org = "org") =>
        db.begin((tx) =>
          execute(tx, org, "m", { ...finding, ...props }, "run"),
        );
      const revert = (effect: Effect) =>
        db.begin((tx) => undo(tx, "org", "m", effect));
      await expect(run({}, "other")).rejects.toThrow(/proprietário/);
      await expect(run({ action: "review" })).rejects.toThrow();
      const created = await run({});
      expect(created.action).toBe("task");
      await revert(created);
      expect(await db`select id from crm_task`).toHaveLength(0);
      const task = await run({});
      await db`update crm_task set due_at=now()-interval '1 hour'`;
      const priority = await run({
        action: "priority",
        source: task.id!,
        target: "2",
      });
      await expect(revert(task)).rejects.toThrow();
      await revert(priority);
      expect((await db`select priority from crm_task`)[0]?.priority).toBe(1);
      await db`insert into message(id,organization_id,conversation_id,direction,text) values('i','org','c','in','Olá')`;
      const assign = () => run({ action: "assign", source: "c", target: "m" });
      const results = await Promise.allSettled([assign(), assign()]);
      const success = results.filter((r) => r.status === "fulfilled");
      expect(success).toHaveLength(1);
      await revert(success[0]!.value);
      const reassigned = await assign();
      await db`update conversation set updated_at=clock_timestamp() where id='c'`;
      await expect(revert(reassigned)).rejects.toThrow();
      await db`update conversation set assignee_id=null where id='c'`;
      await db`insert into message(id,organization_id,conversation_id,direction,text,status,origin) values('o','org','c','out','Olá','sent','manual')`;
      await expect(assign()).rejects.toThrow();
      await db`insert into sales_funnel(id,organization_id,name,ai_mode) values('f','org','Vendas','automatic')`;
      await db`insert into pipeline_stage(id,organization_id,name,position,funnel_id) values('s','org','Inicial',1,'f'),('d','org','Final',2,'f')`;
      await db`update sales_funnel set ai_accepted_stage='d' where id='f'`;
      await db`insert into lead(id,organization_id,contact_id,stage_id,last_activity_at) values ('l','org','p','s',now()-interval '9 days')`;
      const follow = await run({ action: "followup" });
      expect(
        (await db`select links from crm_task where id=${follow.id!}`)[0]?.links,
      ).toEqual([{ kind: "lead", id: "l" }]);
      await revert(follow);
      const [proposal] =
        await db`insert into crm_proposal(organization_id,contact_id,title,total_cents,billing_type,due_date,valid_until,content,payer_snapshot,status,accepted_at) values ('org','p','QA',100,'PIX',current_date,current_date,'{}','{}','accepted',now()) returning id`;
      const stage: Finding = {
        ...finding,
        action: "stage",
        target: "d",
        code: "accepted:" + proposal!.id,
      };
      await expect(
        db.begin(async (tx) => {
          await execute(tx, "org", "m", stage, "run");
          throw Error("Simular rollback");
        }),
      ).rejects.toThrow("Simular rollback");
      expect(await db`select id from lead_stage_event`).toHaveLength(0);
      const moved = await run(stage);
      expect(moved.reversible).toBe("no");
      await expect(run(stage)).rejects.toThrow();
      expect(
        await db`select id from lead_stage_event where lead_id='l' and to_stage_id='d'`,
      ).toHaveLength(1);
      expect(
        await db`select proposal_id from funnel_proposal_stage_receipt`,
      ).toHaveLength(1);
    } finally {
      try {
        await db?.end({ timeout: 1 });
      } finally {
        docker("rm", "-f", id);
      }
    }
  },
  45000,
);
