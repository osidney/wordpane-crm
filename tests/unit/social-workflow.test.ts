import { drizzle } from "drizzle-orm/postgres-js";
import { it, expect, vi } from "vitest";
import { socialPlan, trackedUrl, validSlots } from "@/lib/social-workflow";
import { governance, manageSocial } from "@/server/marketing/social-governance";
import { runSocialJobs } from "@/server/marketing/social-worker";
import { socialAction } from "@/server/marketing/social-actions";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import postgres from "postgres";
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/server/marketing/access", () => ({
  marketingOwner: () => ({ organizationId: "alpha", userId: "a" }),
}));
vi.mock("@/server/branding", () => ({
  getBranding: () => ({ currency: "BRL" }),
}));
vi.mock("@/lib/ai", () => ({ chatJson: vi.fn() }));
vi.mock("@/server/zernio", () => ({
  ZERNIO_BASE: "https://example.test/api/v1",
}));
vi.mock("@/server/zernio/saved-keys", () => ({
  savedToken: vi.fn(),
  savedKeys: vi.fn(),
}));
vi.mock("@/server/marketing/social-creative-ai", () => ({
  generateSocialPost: async () => ({
    caption: "Publicação sem envio",
    media: "",
  }),
}));
it("mantém o destino do formulário e adiciona a atribuição orgânica", () => {
  const url = new URL(
    trackedUrl("https://example.test/f/x?a=1#b", "abc", "instagram"),
  );
  expect(url.searchParams.get("a")).toBe("1");
  expect(url.searchParams.get("utm_content")).toBe("abc");
  expect(url.searchParams.get("utm_medium")).toBe("organic_social");
  expect(url.hash).toBe("#b");
  expect(() => trackedUrl("javascript:alert(1)", "abc", "abc")).toThrow();
});
it("restringe automação a horários finitos, futuros e com confirmação", () => {
  const first = new Date(Date.now() + 3600000).toISOString();
  expect(validSlots([first])).toBe(true);
  expect(validSlots([first, first])).toBe(false);
  expect(validSlots([new Date().toISOString()])).toBe(false);
  expect(
    socialPlan.safeParse({
      mode: "automatic",
      brief: "Uma oferta para hoje",
      accounts: ["a"],
      dates: [first],
      image: true,
    }).success,
  ).toBe(false);
});
it.runIf(process.env.MARKETING_SOCIAL_POSTGRES === "1")(
  "fila, portal e isolamento com PostgreSQL",
  async () => {
    vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
    const fake = vi.fn();
    vi.stubGlobal("fetch", fake);
    const cmd = (...args: string[]) =>
      execFileSync("docker", args, { encoding: "utf8" }).trim();
    const password = randomBytes(22).toString("hex");
    const id = cmd(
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
      for (let i = 0; i < 90; i++) {
        if (
          cmd(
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
      db = postgres({
        host: "127.0.0.1",
        port: Number(cmd("port", id, "5432/tcp").split(":")[1]),
        user: "postgres",
        database: "postgres",
        password,
      });
      drizzle(db);
      await db.unsafe(
        "create table organization(id text primary key);insert into organization values ('alpha'),('beta');",
      );
      await db.unsafe("create table calendar_settings(organization_id text,timezone text)");
      await db.unsafe(readFileSync("drizzle/0217_autonomy.sql", "utf8"));
      await db.unsafe(readFileSync("drizzle/0192_social_studio.sql", "utf8"));
      await db.unsafe(
        readFileSync("drizzle/0197_social_workflows.sql", "utf8"),
      );
      await db.unsafe(`create table settings_module(organization_id text,module text);insert into settings_module values('alpha','marketing'),('alpha','customer_portal');
 create table member(organization_id text,role text,user_id text,team_invitation_pending boolean);insert into member values('alpha','owner','a',false);
 create table contact(id text,organization_id text,name text,archived_at timestamp);insert into contact values('client','alpha','Cliente',null);
 create table customer_portal_member(organization_id text,contact_id text,role text,active boolean);insert into customer_portal_member values('alpha','client','manager',true),('beta','other','manager',true);`);
      const plan = {
        mode: "supervised" as const,
        accounts: ["local-fb"],
        brief: "Ofertas de dezembro",
        confirmed: true as const,
        image: false,
        dates: [new Date(Date.now() + 3600000).toISOString()],
      };
      expect(await manageSocial("local", { kind: "plan", plan })).toMatch(
        /programada/,
      );
      await Promise.all([runSocialJobs(), runSocialJobs()]);
      const [draft] = await db`select * from marketing_social_post`;
      expect(draft?.state).toBe("draft");
      expect((await governance("local")).contacts).toHaveLength(1);
      const action = {
        kind: "request" as const,
        id: draft!.id,
        contact: "other",
      };
      expect(await manageSocial("local", action)).not.toMatch(
        /Disponível no portal/,
      );
      expect(
        await manageSocial("local", { ...action, contact: "client" }),
      ).toMatch(/Disponível no portal/);
      expect(
        (
          await socialAction({
            action: "approve",
            key: "local",
            id: draft!.id,
            post: draft!.document,
            confirmed: true,
          })
        ).error,
      ).toBeTruthy();
      expect(
        await manageSocial("local", { kind: "withdraw", id: draft!.id }),
      ).toMatch(/Removido/);
      await manageSocial("local", {
        kind: "plan",
        plan: { ...plan, mode: "automatic" },
      });
      await db`update marketing_social_job set run_at=now() where status='waiting'`;
      await Promise.all([runSocialJobs(), runSocialJobs()]);
      expect(
        await db`select * from marketing_social_post where state='scheduled'`,
      ).toHaveLength(1);
      await db`insert into autonomy_control (organization_id,policies)
        values('alpha','{"marketing":{"mode":"auto","goal":"Revisar","actions":["generate"],"limit":5,"agents":[],"channels":[],"from":0,"until":24}}')`;
      await manageSocial("local", {
        kind:"plan",plan:{...plan,mode:"automatic",dates:[new Date(Date.now()+7200000).toISOString()]}
      });
      await db`update marketing_social_job set run_at=now() where status='waiting'`;
      await runSocialJobs();
      expect(await db`select action,status from autonomy_activity order by action`).toEqual([
        {action:"generate",status:"done"},{action:"publish",status:"blocked"}
      ]);
      expect(await db`select * from marketing_social_post where state='scheduled'`).toHaveLength(1);
      expect(fake).not.toHaveBeenCalled();
    } finally {
      await db?.end();
      cmd("rm", "-f", id);
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  },
  50000,
);
