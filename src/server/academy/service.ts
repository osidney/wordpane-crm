import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { prerequisite, grade } from "./exams";
import { eq, desc, sql, and } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  academyCourse as c,
  academyGrant as g,
  academyProgress as p,
  academyCertificate as cert,
} from "@/lib/db/academy-schema";
import type {
  AdminAction,
  AdminData,
  StudentData,
  StudentAction,
  Course,
} from "@/lib/academy";
import type { PortalMember } from "@/server/customer-portal/access";
import { inviteStudent } from "./invite";

const iso = (s: string) => new Date(s).toISOString();
const courseRow = ({ id, data, updatedAt }: typeof c.$inferSelect): Course => ({
  ...data,
  id,
  updatedAt: iso(updatedAt),
});
const minutes = (course: Course) =>
  course.lessons.reduce((n, l) => n + l.minutes, 0);
const published = sql`(${c.data}->>'published')::boolean`;

function available(m: PortalMember) {
  return and(
    published,
    prerequisite(m),
    sql`(exists(select 1 from academy_paid_contract pc
 join academy_package ap on ap.organization_id=pc.organization_id and ap.plan_id=pc.plan_id
 where pc.organization_id=academy_course.organization_id and pc.contact_id=${m.contactId} and ap.course_id=academy_course.id)
 or exists (select 1 from academy_grant a
 where a.organization_id=academy_course.organization_id and a.course_id=academy_course.id
 and (a.starts_at is null or a.starts_at<=now()) and (a.ends_at is null or a.ends_at>now())
 and (a.member_id=${m.id} or exists(
 select 1 from commerce_contract cc join settings_module sm on sm.organization_id=cc.organization_id and sm.module='commerce'
 where cc.organization_id=a.organization_id and cc.contact_id=${m.contactId}
 and cc.plan_id=a.service_id and cc.state='active' and (now() at time zone 'America/Sao_Paulo')::date between cc.starts_on and cc.ends_on
 and ((cc.snapshot->>'automatic' is distinct from 'true' and not exists(select 1 from academy_offer ao where ao.organization_id=cc.organization_id and ao.plan_id=cc.plan_id))
 or exists(select 1 from academy_paid_contract pc where pc.organization_id=cc.organization_id and pc.id=cc.id))))))`,
  );
}
function certificates(org: string, member?: string) {
  return getDb()
    .select({
      id: cert.id,
      courseId: cert.courseId,
      title: cert.title,
      instructor: cert.instructor,
      minutes: cert.minutes,
      student: cert.student,
      design: cert.design,
      signature: cert.signature,
      statement: cert.statement,
      issuedAt: cert.issuedAt,
    })
    .from(cert)
    .where(
      scoped(
        cert.organizationId,
        org,
        member ? eq(cert.memberId, member) : undefined,
      ),
    )
    .orderBy(desc(cert.issuedAt))
    .then((rows) =>
      rows.map((r) => ({
        ...r,
        design: r.design ?? undefined,
        issuedAt: iso(r.issuedAt),
      })),
    );
}
export async function studentData(member: PortalMember): Promise<StudentData> {
  const db = getDb(),
    org = member.org;
  const [courses, progress, awards, attempts] = await Promise.all([
    db.transaction(async (tx) => {
      // This short, tenant-scoped query can trigger disproportionate PostgreSQL JIT overhead.
      await tx.execute(sql`set local jit = off`);
      return tx
        .select({ course: c, accessible: sql<boolean>`${available(member)}` })
        .from(c)
        .where(scoped(c.organizationId, org, published))
        .orderBy(desc(c.updatedAt));
    }),
    db
      .select({
        courseId: p.courseId,
        lessonId: p.lessonId,
        seconds: p.seconds,
        done: p.done,
        note: p.note,
        updatedAt: p.updatedAt,
      })
      .from(p)
      .where(scoped(p.organizationId, org, eq(p.memberId, member.id)))
      .orderBy(desc(p.updatedAt)),
    certificates(org, member.id),
    db.execute<{ course_id: string; revision: string; score: number }>(
      sql`select course_id,revision,score from academy_attempt where organization_id=${org} and member_id=${member.id} order by attempt`,
    ),
  ]);
  const exams: NonNullable<StudentData["exams"]> = {};
  const list = courses.map(({ course, accessible }) => {
    const { exam, ...q } = courseRow(course);
    if (accessible && exam?.revision)
      exams[q.id] = {
        revision: exam.revision,
        limit: exam.limit,
        minimum: exam.minimum,
        questions: exam.questions.map(({ text, options }) => ({
          text,
          options,
        })),
        scores: attempts
          .filter((a) => a.course_id === q.id && a.revision === exam.revision)
          .map((a) => a.score),
      };
    return {
      ...q,
      accessible,
      minutes: minutes(q),
      lessonCount: q.lessons.length,
      lessons: accessible ? q.lessons : [],
    };
  });
  const visible = new Set(
    list.flatMap((q) => q.lessons.map((l) => q.id + l.id)),
  );
  return {
    name: member.name,
    courses: list,
    exams,
    progress: progress
      .filter((r) => visible.has(r.courseId + r.lessonId))
      .map((r) => ({ ...r, updatedAt: iso(r.updatedAt) })),
    certificates: awards,
  };
}

export async function recordProgress(m: PortalMember, input: StudentAction) {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`set local jit = off`);
    const { courseId, lessonId, note, done, seconds } = input;
    const key = { organizationId: m.org, memberId: m.id, courseId };
    // Serialize completion of different lessons by the same learner.
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${m.org + m.id + courseId},0))`,
    );
    const [row] = await tx
      .select()
      .from(c)
      .where(scoped(c.organizationId, m.org, eq(c.id, courseId), available(m)))
      .for("share");
    if (!row || !row.data.lessons.some((l) => l.id === lessonId)) return false;
    const course = courseRow(row);
    await tx
      .insert(p)
      .values({ ...key, lessonId, note, done, seconds })
      .onConflictDoUpdate({
        target: [p.organizationId, p.memberId, p.courseId, p.lessonId],
        set: { note, done, seconds, updatedAt: sql`now()` },
      });
    if (
      done &&
      course.certificate &&
      (!course.exam ||
        (
          await tx.execute(
            sql`select 1 from academy_attempt where organization_id=${m.org} and member_id=${m.id} and course_id=${courseId} and revision=${course.exam.revision} and passed`,
          )
        ).length)
    ) {
      const finished = await tx
        .select({ id: p.lessonId })
        .from(p)
        .where(
          scoped(
            p.organizationId,
            m.org,
            eq(p.memberId, m.id),
            eq(p.courseId, courseId),
            eq(p.done, true),
          ),
        );
      if (course.lessons.every((l) => finished.some((r) => r.id === l.id)))
        await tx
          .insert(cert)
          .values({
            ...key,
            title: course.title,
            instructor: course.instructor,
            minutes: minutes(course),
            student: m.name,
            design: course.design,
            signature: course.signature,
            statement: course.statement,
          })
          .onConflictDoNothing();
    }
    return true;
  });
}

export async function adminData(org: string): Promise<AdminData> {
  const db = getDb();
  const [courses, grants, members, services, students, awards] =
    await Promise.all([
      db
        .select()
        .from(c)
        .where(scoped(c.organizationId, org))
        .orderBy(desc(c.updatedAt)),
      db.select().from(g).where(scoped(g.organizationId, org)),
      db.execute<AdminData["members"][number]>(
        sql`select m.id,coalesce(ct.name,m.email) as name,m.email from customer_portal_member m join contact ct on ct.organization_id=m.organization_id and ct.id=m.contact_id where m.organization_id=${org} and m.active and ct.archived_at is null order by name`,
      ),
      db.execute<AdminData["services"][number]>(
        sql`select id,data->>'name' as name from commerce_plan where organization_id=${org} and exists(select 1 from settings_module where organization_id=${org} and module='commerce') order by name`,
      ),
      db
        .select({
          memberId: p.memberId,
          courseId: p.courseId,
          lastAt: sql<string>`max(${p.updatedAt})`,
          percent: sql<number>`(100*(count(*) filter(where ${p.done}) + case when exists(
            select 1 from academy_attempt aa where aa.organization_id=${c.organizationId} and aa.member_id=${p.memberId}
            and aa.course_id=${p.courseId} and aa.revision=(${c.data}->'exam'->>'revision')::uuid and aa.passed
          ) then 1 else 0 end)/nullif(jsonb_array_length(${c.data}->'lessons') + case when ${c.data} ? 'exam' then 1 else 0 end,0))::int`,
        })
        .from(p)
        .innerJoin(
          c,
          and(eq(c.organizationId, p.organizationId), eq(c.id, p.courseId)),
        )
        .where(
          scoped(
            p.organizationId,
            org,
            sql`exists(select 1 from jsonb_array_elements(${c.data}->'lessons') l where l->>'id'=${p.lessonId}::text)`,
          ),
        )
        .groupBy(p.memberId, p.courseId, c.organizationId, c.id)
        .orderBy(desc(sql`max(${p.updatedAt})`)),
      certificates(org),
    ]);
  return {
    courses: courses.map(courseRow),
    members,
    services,
    students: students.map((r) => ({ ...r, lastAt: iso(r.lastAt) })),
    certificates: awards,
    grants: grants.map((r) => ({
      id: r.id,
      courseId: r.courseId,
      serviceId: r.serviceId,
      memberId: r.memberId,
      startsAt: r.startsAt && iso(r.startsAt),
      endsAt: r.endsAt && iso(r.endsAt),
    })),
  };
}

export class AcademyConflict extends Error {}
export async function updateAcademy(org: string, input: AdminAction) {
  const db = getDb();
  if (input.action === "save") {
    const { id, updatedAt, ...data } = input.course;
    await db.transaction(async (db) => {
      await db.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${org + ":academy-courses"},0))`,
      );
      if (data.prerequisite) {
        const rows = await db
          .select({ id: c.id, data: c.data })
          .from(c)
          .where(scoped(c.organizationId, org));
        const seen = new Set([id]);
        let prev: string | undefined = data.prerequisite;
        while (prev) {
          if (seen.has(prev))
            throw new AcademyConflict(
              "A trilha não pode ter pré-requisitos circulares.",
            );
          seen.add(prev);
          const old = rows.find((r) => r.id === prev);
          if (!old) throw new AcademyConflict("Pré-requisito não encontrado.");
          prev = old.data.prerequisite;
        }
      }
      if (data.exam) {
        const previous = id
          ? (
              await db
                .select()
                .from(c)
                .where(scoped(c.organizationId, org, eq(c.id, id)))
            )[0]?.data.exam
          : undefined;
        const same =
          previous?.revision &&
          isDeepStrictEqual(
            { ...previous, revision: null },
            { ...data.exam, revision: null },
          );
        data.exam = {
          ...data.exam,
          revision: same ? previous!.revision : randomUUID(),
        };
      }
      if (!id) await db.insert(c).values({ organizationId: org, data });
      else {
        if (!updatedAt)
          throw new AcademyConflict("Atualize a página antes de editar.");
        const [saved] = await db
          .update(c)
          .set({ data, updatedAt: sql`clock_timestamp()` })
          .where(
            scoped(
              c.organizationId,
              org,
              eq(c.id, id),
              eq(c.updatedAt, updatedAt),
            ),
          )
          .returning({ id: c.id });
        if (!saved)
          throw new AcademyConflict(
            "Curso alterado por outra pessoa. Atualize a página.",
          );
      }
    });
    return;
  }
  if (input.action === "revoke") {
    await db.delete(g).where(scoped(g.organizationId, org, eq(g.id, input.id)));
    return;
  }
  const { id, ...data } = input.grant;
  const saved = await db.transaction(async (tx) => {
    const [course] = await tx
      .select()
      .from(c)
      .where(scoped(c.organizationId, org, eq(c.id, data.courseId)))
      .for("share");
    if (!course) throw new AcademyConflict("Curso indisponível.");
    const valid = data.memberId
      ? await tx.execute(
          sql`select m.id from customer_portal_member m join contact ct on ct.organization_id=m.organization_id and ct.id=m.contact_id where m.organization_id=${org} and m.id=${data.memberId} and m.active and ct.archived_at is null for share`,
        )
      : await tx.execute(
          sql`select id from commerce_plan where organization_id=${org} and id=${data.serviceId} and exists(select 1 from settings_module where organization_id=${org} and module='commerce') for share`,
        );
    if (!valid.length)
      throw new AcademyConflict("Aluno ou serviço indisponível.");
    const [grant] = id
      ? await tx
          .update(g)
          .set(data)
          .where(scoped(g.organizationId, org, eq(g.id, id)))
          .returning()
      : await tx
          .insert(g)
          .values({ ...data, organizationId: org })
          .onConflictDoNothing()
          .returning();
    if (!grant)
      throw new AcademyConflict(
        "Acesso já registrado ou alterado. Verifique as regras de acesso.",
      );
    return { grant, published: course.data.published };
  });
  if (
    !id &&
    data.memberId &&
    input.welcome &&
    (input.welcome.email || input.welcome.whatsapp)
  ) {
    if (
      !saved.published ||
      (data.startsAt && Date.parse(data.startsAt) > Date.now()) ||
      (data.endsAt && Date.parse(data.endsAt) <= Date.now())
    )
      return "Acesso salvo. Convite não enviado porque o curso ainda não está disponível.";
    return await inviteStudent(org, saved.grant, input.welcome).catch(
      () => "Acesso salvo, mas o envio do convite não foi confirmado.",
    );
  }
}

export async function submitExam(
  m: PortalMember,
  courseId: string,
  revision: string,
  answers: number[],
) {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`set local jit = off`);
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${m.org + m.id + courseId},0))`,
    );
    const [row] = await tx
      .select()
      .from(c)
      .where(scoped(c.organizationId, m.org, eq(c.id, courseId), available(m)))
      .for("share");
    const exam = row?.data.exam;
    if (!row || !exam || exam.revision !== revision) return false;
    const course = courseRow(row);
    const finished = await tx
      .select()
      .from(p)
      .where(
        scoped(
          p.organizationId,
          m.org,
          eq(p.memberId, m.id),
          eq(p.courseId, courseId),
          eq(p.done, true),
        ),
      );
    if (!course.lessons.every((l) => finished.some((f) => f.lessonId === l.id)))
      return false;
    const attempts = await tx.execute<{ passed: boolean }>(
      sql`select passed from academy_attempt where organization_id=${m.org} and course_id=${courseId} and member_id=${m.id} and revision=${revision}`,
    );
    const result = grade(exam, answers);
    if (
      !result ||
      attempts.length >= exam.limit ||
      attempts.some((a) => a.passed)
    )
      return false;
    await tx.execute(
      sql`insert into academy_attempt (organization_id,course_id,member_id,revision,attempt,score,passed) values (${m.org},${courseId},${m.id},${revision},${attempts.length + 1},${result.score},${result.passed})`,
    );
    if (result.passed && course.certificate)
      await tx
        .insert(cert)
        .values({
          organizationId: m.org,
          memberId: m.id,
          courseId,
          title: course.title,
          instructor: course.instructor,
          minutes: minutes(course),
          student: m.name,
          design: course.design,
          signature: course.signature,
          statement: course.statement,
        })
        .onConflictDoNothing();
    return true;
  });
}
