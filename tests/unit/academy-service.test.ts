import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { adminSchema, studentSchema } from "@/server/academy/validation";
import {
  submitExam,
  recordProgress,
  studentData,
  adminData,
  updateAcademy,
} from "@/server/academy/service";
import type { PortalMember } from "@/server/customer-portal/access";
vi.mock("@/server/academy/invite", () => ({ inviteStudent: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDb: () => db }));
const pg = postgres("postgres://postgres:postgres@127.0.0.1:5432/vocero", {
  max: 1,
  connection: { search_path: "pg_temp,pg_catalog" },
  onnotice: () => {},
});
const db = drizzle(pg);
const lesson = {
  id: randomUUID(),
  title: "Boas vindas",
  module: "Introdução",
  url: "https://example.org/video.mp4",
  minutes: 5,
  description: "Aula",
  materials: [],
};
const course = {
  id: "",
  updatedAt: "",
  title: "Treinamento",
  description: "Curso de teste",
  category: "Vendas",
  instructor: "Ana",
  published: true,
  certificate: true,
  design: {
    style: "classic" as const,
    color: "#174562",
    heading: "Formação",
    issuer: "Escola",
  },
  lessons: [lesson],
  cover: "",
};
const member: PortalMember = {
  id: randomUUID(),
  org: "a",
  contactId: "x",
  email: "a@example.org",
  name: "Aluno",
  role: "manager",
};
const grant = {
  id: "",
  memberId: member.id,
  serviceId: null,
  startsAt: null,
  endsAt: null,
  courseId: randomUUID(),
};

test("rejects unsafe video, ambiguous access, duplicate lessons, empty progress", () => {
  expect(adminSchema.safeParse({ action: "save", course }).success).toBe(true);
  for (const patch of [
    { color: "url(example)" },
    { style: "unknown" },
    { heading: "a".repeat(61) },
  ]) {
    expect(
      adminSchema.safeParse({
        action: "save",
        course: { ...course, design: { ...course.design, ...patch } },
      }).success,
    ).toBe(false);
  }
  for (const lessons of [
    [],
    [lesson, lesson],
    [{ ...lesson, url: "https://example.org/iframe" }],
    [{ ...lesson, materials: [{ title: "Site", url: "javascript:alert(1)" }] }],
  ]) {
    expect(
      adminSchema.safeParse({ action: "save", course: { ...course, lessons } })
        .success,
    ).toBe(false);
  }
  expect(
    adminSchema.safeParse({
      action: "grant",
      grant: { ...grant, serviceId: "also" },
    }).success,
  ).toBe(false);
  expect(
    studentSchema.safeParse({
      action: "progress",
      courseId: grant.courseId,
      lessonId: lesson.id,
    }).success,
  ).toBe(false);
});
// Opt in against docker-compose.dev.yml. Only temporary tables in a single isolated connection.
test.runIf(process.env.ACADEMY_LOCAL_TEST === "1")(
  "migration, member access, progress, certificates and active service access",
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
      await pg`insert into customer_portal_member values('a',${member.id},true,'x',${member.email})`;
      await pg.unsafe(
        readFileSync("drizzle/0206_academy.sql", "utf8").replaceAll(
          "CREATE TABLE",
          "CREATE TEMP TABLE",
        ),
      );
      await pg.unsafe(
        readFileSync("drizzle/0207_academy_commerce.sql", "utf8")
          .replaceAll("CREATE TABLE", "CREATE TEMP TABLE")
          .replace("CREATE VIEW", "CREATE TEMP VIEW"),
      );
      await pg.unsafe(
        readFileSync("drizzle/0208_academy_exams.sql", "utf8").replaceAll(
          "CREATE TABLE",
          "CREATE TEMP TABLE",
        ),
      );
      await pg.unsafe(
        readFileSync("drizzle/0210_academy_certificate_design.sql", "utf8"),
      );
      await updateAcademy("a", { action: "save", course });
      const saved = (await adminData("a")).courses[0]!;
      expect((await adminData("b")).courses).toHaveLength(0);
      const courseId = saved.id,
        progress = {
          action: "progress" as const,
          courseId,
          lessonId: lesson.id,
        };
      expect((await studentData(member)).courses[0]?.lessons).toHaveLength(0);
      expect(await recordProgress(member, { ...progress, done: true })).toBe(
        false,
      );
      await updateAcademy("a", {
        action: "grant",
        grant: { ...grant, courseId },
      });
      expect((await studentData(member)).courses[0]?.accessible).toBe(true);
      await recordProgress(member, { ...progress, note: "Privada" });
      await recordProgress(member, { ...progress, seconds: 80 });
      await recordProgress(member, { ...progress, done: true });
      await recordProgress(member, { ...progress, done: true });
      expect((await studentData(member)).progress[0]).toMatchObject({
        note: "Privada",
        seconds: 80,
        done: true,
      });
      const data = await adminData("a");
      expect(data.certificates).toHaveLength(1);
      expect(data.certificates[0]?.design).toEqual(course.design);
      expect(data.students[0]?.percent).toBe(100);
      await updateAcademy("a", { action: "revoke", id: data.grants[0]!.id });
      await updateAcademy("a", {
        action: "grant",
        grant: { ...grant, courseId, memberId: null, serviceId: "plan" },
      });
      expect((await studentData(member)).courses[0]?.accessible).toBe(false);
      await pg`insert into commerce_contract values ('a','x','plan','active',current_date-1,current_date+1)`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(true);
      await pg`insert into academy_offer(organization_id,plan_id,enabled,coupon,percent) values('a','plan',true,'',0)`;
      await pg`insert into academy_package values('a','plan',${courseId})`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(false);
      await pg`delete from academy_grant`;
      await pg`insert into commerce_order values('a','o','cid','production','ready','service',5000,current_date,true)`;
      await pg`insert into commerce_bill values('a','o','production',current_date,5000,'CONFIRMED')`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(true);
      await pg`update commerce_bill set status='REFUNDED'`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(false);
      await pg`update commerce_bill set status='RECEIVED',due=current_date-45`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(false);
      await pg`insert into commerce_bill values('a','o','production',current_date,5000,'RECEIVED')`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(true);
      await pg`update commerce_contract set state='cancelled'`;
      expect((await studentData(member)).courses[0]?.accessible).toBe(false);
      await updateAcademy("a", {
        action: "save",
        course: {
          ...saved,
          design: { ...course.design, style: "modern" },
          published: false,
        },
      });
      expect((await adminData("a")).certificates[0]?.design).toEqual(
        course.design,
      );
      expect((await studentData(member)).courses).toHaveLength(0);
      const exam = {
        questions: [
          { text: "Quanto é dois mais dois?", options: ["3", "4"], correct: 1 },
        ],
        minimum: 70,
        limit: 2,
      };
      await updateAcademy("a", {
        action: "save",
        course: { ...course, title: "Início", exam, signature: "Coordenação" },
      });
      const first = (await adminData("a")).courses.find(
        (c) => c.title === "Início",
      )!;
      await updateAcademy("a", {
        action: "save",
        course: { ...course, title: "Avançado", prerequisite: first.id },
      });
      const next = (await adminData("a")).courses.find(
        (c) => c.title === "Avançado",
      )!;
      await expect(
        updateAcademy("a", {
          action: "save",
          course: { ...first, prerequisite: next.id },
        }),
      ).rejects.toThrow("circulares");
      for (const c of [first, next])
        await updateAcademy("a", {
          action: "grant",
          grant: { ...grant, courseId: c.id },
        });
      const examData = await studentData(member);
      expect(JSON.stringify(examData)).not.toContain('"correct"');
      expect(examData.courses.find((c) => c.id === next.id)?.accessible).toBe(
        false,
      );
      expect(
        await recordProgress(member, {
          ...progress,
          courseId: next.id,
          done: true,
        }),
      ).toBe(false);
      const attempt = (n: number) =>
        submitExam(member, first.id, first.exam!.revision!, [n]);
      expect(await attempt(1)).toBe(false);
      await recordProgress(member, {
        ...progress,
        courseId: first.id,
        done: true,
      });
      expect(await attempt(2)).toBe(false);
      expect(await attempt(0)).toBe(true);
      expect((await studentData(member)).certificates).toHaveLength(1);
      expect(await attempt(1)).toBe(true);
      expect(await attempt(1)).toBe(false);
      const result = await studentData(member);
      expect(
        result.certificates.find((c) => c.courseId === first.id)?.signature,
      ).toBe("Coordenação");
      expect(
        result.certificates.find((c) => c.courseId === first.id)?.design,
      ).toEqual(course.design);
      expect(result.exams?.[first.id]?.scores).toEqual([0, 100]);
      expect(result.courses.find((c) => c.id === next.id)?.accessible).toBe(
        true,
      );
    } finally {
      await pg.end();
    }
  },
);
