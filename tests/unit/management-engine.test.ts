import { initial } from "@/lib/autonomy";
import { ManagementDay } from "@/components/management/day";
import { renderToStaticMarkup } from "react-dom/server";
import { drizzle } from "drizzle-orm/postgres-js";
// MANAGEMENT_ENGINE_POSTGRES=1 pnpm exec vitest run tests/unit/management-engine.test.ts
// Lê apenas a estrutura do CRM local. Todas as escritas usam um PostgreSQL descartável.
import { readFileSync } from "node:fs";
import { vi } from "vitest";
import { manage } from "@/server/management/actions";
import { scan, decide, permitted } from "@/server/management/engine";
import { dashboard, defaults, rank } from "@/server/management/store";
import { tick } from "@/server/management/worker";
import { chatJson } from "@/lib/ai";
vi.mock("@/lib/ai", () => ({chatJson: vi.fn(async()=>({ok:true,data:{summary:"Plano fictício"}}))}));
vi.mock("@/lib/db", () => ({ schema: {}, getSql: () => db }));
vi.mock("@/lib/auth/session", () => ({
  getSessionOrNull: async () => ({
    role: "owner",
    organizationId: "org",
    userId: "u",
  }),
}));
vi.mock("@/server/analytics/period", () => ({
  businessTimezone: async () => "America/Sao_Paulo",
}));
vi.mock("@/server/ai/team-store", () => ({
  published: async () => ({ config: { enabled:true,agents: [{id:"a",name:"Lia",enabled:true,permissions:["task"]}] } }),
}));
vi.mock("@/server/management/diagnose", () => ({
  diagnose: async () => [sample, { ...sample, source: "y" }],
}));
const sample: Finding = {
  manager: "sales",
  source: "x",
  severity: 2,
  code: "op",
  action: "task",
  title: "Conferir atividade",
  detail: "Verificar cadastro",
  href: "/contacts",
};
it("respeita níveis, feedback, objetivo e confirmação humana", () => {
  const p = {
    ...defaults("sales"),
    goal: "cadastro",
    enabled: true,
    allowed: ["task" as const],
  };
  expect(permitted(p, sample, false)).toBe(false);
  expect(permitted({ ...p, level: 2 }, sample, false)).toBe(true);
  expect(permitted({ ...p, level: 2 }, sample, true)).toBe(false);
  expect(
    permitted({ ...p, level: 4 }, { ...sample, action: "review" }, true),
  ).toBe(false);
  expect(rank(sample, { ...p, level: 4 }, 2)).toBeGreaterThan(
    rank(sample, { ...p, level: 3 }, 2),
  );
});
it("requer nova autorização antes de criar tarefas de áreas que eram apenas informativas",()=>{
 for(const manager of ["finance","agenda","marketing"]){
  const p={...defaults(manager),enabled:true,level:3,allowed:["task" as const]};
  const f={...sample,manager};
  expect(permitted(p,f,true)).toBe(false);
  expect(permitted({...p,internalReviews:true},f,true)).toBe(true);
 }
});
import type { Finding } from "@/lib/management";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
import { expect, it } from "vitest";
let db: ReturnType<typeof postgres>;
it.runIf(process.env.MANAGEMENT_ENGINE_POSTGRES === "1")(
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
      if (!(await db`select to_regclass('management_space') t`)[0]?.t)
        await db.unsafe(readFileSync("drizzle/0189_management.sql", "utf8"));
      drizzle(db);
      const c = { org: "org", member: "m" };
      const p = {
        ...defaults("sales"),
        level: 3,
        enabled: true,
        allowed: ["task" as const],
        limit: 1,
      };
      const first = await manage({ kind: "load" });
      expect(first.error).toBeUndefined();
      expect(first.data?.paused).toBe(true);
      expect(
        (await manage({ kind: "simulate" })).data?.simulation,
      ).toHaveLength(2);
      expect(await db`select * from management_item`).toHaveLength(0);
      expect((await manage({ kind: "save", policy: p })).error).toBeUndefined();
      expect((await manage({ kind: "save", policy: p })).error).toContain(
        "outra aba",
      );
      await scan(c);
      const day = await ManagementDay({org:"org", owner:true, member:"m", personal:true});
      expect(renderToStaticMarkup(day)).toContain("Plano dos gestores");
      expect(renderToStaticMarkup(day)).toContain("Conferir atividade");
      expect(await ManagementDay({org:"org", owner:false, member:"m", personal:true})).toBeNull();
      const [item] = await db`select id from management_item`;
      await expect(decide(c, item!.id, "approve")).rejects.toThrow(/pausada/);
      await manage({ kind: "pause", paused: false });
      if (!(await db`select to_regclass('autonomy_control') as name`)[0]!.name)
        await db.unsafe(readFileSync("drizzle/0217_autonomy.sql","utf8"));
      await db`insert into autonomy_control(organization_id,paused) values('org',true)`;
      await scan(c,true);
      expect(await db`select * from crm_task`).toHaveLength(0);
      expect(await db`select * from management_item where status='open' and note like 'Aguardando revisão%'`).toHaveLength(2);
      await db`update autonomy_control set paused=false,policies=${JSON.stringify({management:{...initial, mode:"manager",goal:"Teste",actions:["task"],channels:["sales"]}})}::text::jsonb`;
      await db`update management_policy set next_run=now()`;
      await Promise.all([scan(c, true), scan(c, true)]);
      const d = await dashboard(c);
      expect(d.usage.sales?.count).toBe(1);
      const done = d.items.find((i) => i.status === "done")!;
      expect(done.canUndo).toBe(true);
      expect(done.taskId).toBeTruthy();
      expect(await db`select reference from autonomy_activity where status='done' and finished_at is not null`).toMatchObject([{reference:done.id}]);
      expect(renderToStaticMarkup(await ManagementDay({org:"org",owner:true,member:"m",personal:true}))).toContain("/tarefas/"+done.taskId);
      expect(d.items.filter((i) => i.status === "open")).toHaveLength(1);
      expect(await db`select * from crm_task`).toHaveLength(1);
      await decide(c, done.id, "positive");
      await decide(c, done.id, "undo");
      expect(await db`select * from crm_task`).toHaveLength(0);
      await expect(decide(c, done.id, "undo")).rejects.toThrow();
      await expect(
        decide(c, d.items.find((i) => i.status === "open")!.id, "approve"),
      ).rejects.toThrow(/diário/);
      expect(
        (await dashboard(c)).items.find((i) => i.id === done.id)?.feedback,
      ).toBe(1);
      const daily = {...p, revision: 1, level: 1, agent: "a", budget: 100, dailyBrief: true};
      expect((await manage({kind:"save",policy:daily})).error).toBeUndefined();
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","1");
      expect((await manage({kind:"brief",manager:"sales"})).error).toContain("simulador");
      expect(chatJson).not.toHaveBeenCalled();
      vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","0");
      await tick();
      expect(chatJson).toHaveBeenCalledTimes(1);
      expect((await db`select briefs from management_space`)[0]?.briefs.sales).toBe("Plano fictício");
      await db`update management_policy set next_run=now()`;
      await tick();
      expect(chatJson).toHaveBeenCalledTimes(1);
      await db`update member set role='member' where id='m'`;
      expect((await manage({ kind: "load" })).data).toBeUndefined();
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
