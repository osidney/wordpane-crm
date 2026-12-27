import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { adminGoals, personalGoal, saveGoal } from "@/server/academy/goals";
import { academyTick } from "@/server/academy/worker";
import { insights, recordQuestion } from "@/server/academy/insights";
const pg = postgres("postgres://postgres:postgres@127.0.0.1:5432/vocero", {
  max: 1,
  connection: { search_path: "pg_temp,pg_catalog" },
  onnotice: () => {},
});
const id = randomUUID(),
  member = randomUUID(),
  lesson = randomUUID(),
  revision = randomUUID();
const email = vi.fn(async () => true),
  task = vi.fn();
vi.mock("@/lib/db", () => ({ getSql: () => pg }));
vi.mock("@/server/access/scope", () => ({ readCrmAccess: vi.fn() }));
vi.mock("@/server/tasks/service", () => ({
  createTask: (v: unknown) => task(v),
}));
vi.mock("@/server/tasks/access", () => ({ tasksEnabled: async () => true }));
vi.mock("@/server/customer-portal/access", () => ({
  portalUrl: () => "/portal",
}));
vi.mock("@/server/mail/smtp", () => ({ sendAccountEmail: () => email() }));
vi.mock("@/server/academy/service", () => ({
  studentData: async () => ({
    courses: [{ id, title: "Curso", accessible: true }],
  }),
}));
test.runIf(process.env.ACADEMY_LOCAL_TEST === "1")(
  "eventos e relatórios da escola respeitam regras, acesso e deduplicação",
  async () => {
    try {
      await pg.unsafe(`create temp table organization(id text primary key);
 create temp table customer_portal_member(organization_id text,id uuid,active boolean,contact_id text,email text,primary key(organization_id,id));
 create temp table contact(organization_id text,id text,name text,archived_at timestamptz);
 create temp table commerce_plan(organization_id text,id text,data jsonb,primary key(organization_id,id));
 create temp table settings_module(organization_id text,module text);
 create temp table commerce_contract(organization_id text,contact_id text,plan_id text,state text,starts_on date,ends_on date,id text default 'cid',snapshot jsonb default '{"setup":0,"cycle":"monthly"}');
 create temp table commerce_order(organization_id text,id text,contract_id text,environment text,state text,part text,amount int,due date,recurring boolean);
 create temp table commerce_bill(organization_id text,order_id text,environment text,due date,amount int,status text);
 insert into organization values('a'),('b');
 insert into settings_module values('a','commerce');
 insert into commerce_plan values('a','plan','{"name":"Plano"}');
 insert into contact values('a','x','Aluno',null);`);
      await pg.unsafe(
        "alter table customer_portal_member add column role text;create temp table academy_offer(organization_id text,plan_id text);create temp table member(organization_id text,user_id text,role text);insert into member values('a','u','owner');insert into settings_module values('a','academy'),('a','customer_portal');",
      );
      for (const file of [
        "0206_academy",
        "0208_academy_exams",
        "0209_academy_activity",
        "0239_academy_goals",
      ]) {
        await pg.unsafe(
          readFileSync("drizzle/" + file + ".sql", "utf8")
            .replaceAll("CREATE TABLE", "CREATE TEMP TABLE")
            .replaceAll("academy_first_completion()", "pg_temp.academy_first_completion()")
            .replaceAll(
              "academy_detect_lesson()",
              "pg_temp.academy_detect_lesson()",
            ),
        );
      }
      await pg`insert into customer_portal_member values('a',${member},true,'x','demo@example.test','manager')`;
      await pg`insert into academy_course(organization_id,id,data) values('a',${id},${pg.json({ title: "Curso", published: true, exam: { revision }, lessons: [{ id: lesson, title: "Olá" }] })})`;
      await pg`insert into academy_grant(organization_id,course_id,member_id,created_at) values('a',${id},${member},now()-interval '4 days')`;
      await academyTick();
      expect(email).not.toHaveBeenCalled();
      await pg`insert into academy_rules values('a','u',true,true,true,now()-interval '1 day')`;
      await academyTick();
      await academyTick();
      expect(email).toHaveBeenCalledTimes(1);
      await pg`update academy_course set data=jsonb_set(data,'{lessons,1}','{"title":"Nova"}')`;
      await pg`insert into academy_attempt select 'a',${id},${member},${revision},n,30,false,now() from generate_series(1,2)n`;
      await academyTick();
      await academyTick();
      expect(email).toHaveBeenCalledTimes(2);
      expect(task).toHaveBeenCalledTimes(1);
      await recordQuestion("a", id, lesson, member);
      const report = await insights("a", false);
      expect(report).toMatchObject({
        done: 3,
        failed: 0,
        attempts: 2,
        score: 30,
        revenue: null,
      });
      expect(report.lessons[0]?.questions).toBe(1);
      expect((await insights("a", true)).revenue).toBe(0);
      expect((await insights("b", false)).lessons).toEqual([]);
      const learner = {
        id: member, org: "a", contactId: "x", name: "Aluno",
        email: "demo@example.test", role: "manager" as const,
      };
      await pg`update academy_rules set reminder_limit=2, reminder_interval=1, weekly_goal=5 where organization_id='a'`;
      await academyTick();
      expect(email).toHaveBeenCalledTimes(2);
      await pg`update academy_notice set created_at=now()-interval '2 days' where event like 'start:%'`;
      await saveGoal(learner, { personal: 4, muted: true, whatsapp: false });
      await academyTick();
      expect(email).toHaveBeenCalledTimes(2);
      await saveGoal(learner, { personal: 4, muted: false, whatsapp: false });
      await academyTick();
      await academyTick();
      expect(email).toHaveBeenCalledTimes(3);
      expect((await adminGoals("b")).goals).toEqual([]);
      await pg`insert into academy_progress(organization_id,member_id,course_id,lesson_id,done) values('a',${member},${id},${lesson},true)`;
      expect(await personalGoal(learner)).toMatchObject({ completed: 1, school: 5, personal: 4 });
      expect((await adminGoals("a")).goals).toEqual([{ memberId: member, completed: 1, target: 4 }]);
      await pg`update academy_progress set completed_at=now()-interval '2 weeks'`;
      await pg`update academy_progress set done=true,note='Nova nota'`;
      expect((await personalGoal(learner)).completed).toBe(0);
    } finally {
      await pg.end();
    }
  },
  30000,
);
