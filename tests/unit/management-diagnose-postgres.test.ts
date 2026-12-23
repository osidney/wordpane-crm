import { execute, undo } from "@/server/management/execute";
// MANAGEMENT_DIAGNOSE_POSTGRES=1 pnpm exec vitest run tests/unit/management-execute.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { diagnose } from "@/server/management/diagnose";
import { drizzle } from "drizzle-orm/postgres-js";
import { readFileSync } from "node:fs";

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { expect, it, vi } from "vitest";
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ schema:{}, getSql: () => db, getDb: () => drizzle(db) }));
it.runIf(process.env.MANAGEMENT_DIAGNOSE_POSTGRES === "1")(
  "valida triagem por objetivo, isolamento e adoção no Postgres local isolado",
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
      await db`insert into settings_module(organization_id,module) select 'org',unnest(array['commerce','customer_portal','tasks','forms','mailbox','asaas','calendar','proposals','prospecting','projects','campaigns','marketing','academy'])`;
      await db`update conversation set last_inbound_at=now() where id='c'`;

      if (
        !(await db`select to_regclass('management_policy') as table_name`)[0]!
          .table_name
      )
        await db.unsafe(readFileSync("drizzle/0189_management.sql", "utf8"));
      await db`insert into management_space(organization_id) values ('org')`;
      await db`insert into management_policy(organization_id,member_id,manager,settings) values('org','m','prospecting','{"enabled":false,"goal":"Clínicas em Porto Alegre"}')`;
      await db`insert into prospect_company(organization_id,name,category,city) values ('org','A','Clínica médica','Porto Alegre'),('org','B','Clínica','Gramado'),('org','C','Loja','Porto Alegre'),('other','D','Clínica','Porto Alegre')`;
      await db`insert into crm_task(organization_id,creator_id,assignee_id,title,request_id,request_hash) select 'org','m','m','Tarefa',gen_random_uuid(),'hash' from generate_series(1,5)`;
      const sim = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
      await db`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,document,state) values('org',gen_random_uuid(),${sim},'u','demo','{"title":"Teste"}','failed'),('org',gen_random_uuid(),${!sim},'u','demo','{}','failed')`;
      await db`insert into marketing_social_job(organization_id,key_id,owner_id,simulation,mode,brief,accounts,with_image,scheduled,run_at,status) values('org','demo','u',${sim},'supervised','Teste','[]',false,now(),now(),'blocked')`;
      await db`insert into marketing_account(organization_id,provider,account_id,name,currency,timezone,sync_error) values ('org','google','acct','Conta','BRL','UTC','privado')`;
      await db`insert into customer_portal_request(organization_id,contact_id,title,created_at) values('org','p','Solicitação',now()-interval '26 hours')`;
      await db`insert into commerce_plan(organization_id,id,data) values ('org','plano','{}'),('org','pending','{}'),('org','requested','{}')`;
      await db`insert into commerce_contract(organization_id,contact_id,plan_id,state,starts_on,minimum_until,ends_on,body,body_hash,snapshot,created_at)
      select 'org','p',s,s,current_date,current_date,current_date+10,'Teste','hash','{"name":"Plano"}',now()-interval '3 days' from unnest(array['requested','pending']) s`;
      await db`insert into academy_course(organization_id,data) values ('org','{"title":"Aula","published":true}')`;
      await db`insert into academy_grant(organization_id,course_id,service_id,ends_at) select 'org',id,'plano',now()+interval '1 day' from academy_course`;
      const first = await diagnose("org", "m");
      const reviews = first.filter(f=>["editorial","ads","academy","success","contracts","services"].includes(f.manager));
      expect(reviews.map(f=>f.manager).sort()).toEqual(["academy","ads","contracts","editorial","editorial","services","success"]);
      expect(JSON.stringify(reviews)).not.toContain("privado");
      for(const finding of reviews){
        const effect = await db.begin(tx=>execute(tx,"org","m",finding,randomBytes(12).toString("hex")));
        expect(effect.source).toBe(finding.source);
        if(finding.manager==="success") expect((await db`select task_id from customer_portal_request`)[0]!.task_id).toBe(effect.id);
        await db.begin(tx=>undo(tx,"org","m",effect));
      }
      expect((await db`select task_id from customer_portal_request`)[0]!.task_id).toBeNull();
      await db`update marketing_social_post set state='published'`;
      await expect(db.begin(tx=>execute(tx,"org","m",reviews.find(f=>f.code==="post")!,"run"))).rejects.toThrow("Origem alterada");
      expect(first.some((f) => f.manager === "prospecting")).toBe(false);
      expect(first.some((f) => f.code === "adopt-flows")).toBe(true);
      await db`update management_policy set settings=jsonb_set(settings,'{enabled}','true')`;
      const second = await diagnose("org", "m");
      const matches = second.filter((f) => f.manager === "prospecting");
      expect(matches).toHaveLength(1);
      expect(matches[0]!.title).toContain("· A");
      expect(matches[0]!.action).toBe("task");
      await expect(diagnose("other", "m")).rejects.toThrow();
      expect(
        (await db`select count(*)::int total from crm_task`)[0]!.total,
      ).toBe(5);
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
