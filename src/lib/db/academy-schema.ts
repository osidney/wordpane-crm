import {
  pgTable,
  uuid,
  text,
  jsonb,
  timestamp,
  boolean,
  integer,
  primaryKey,
  unique,
} from "drizzle-orm/pg-core";
import type { Course } from "@/lib/academy";
const org = () => text("organization_id").notNull();
const id = () => uuid("id").defaultRandom().notNull();
const fk = () => ({
  memberId: uuid("member_id").notNull(),
  courseId: uuid("course_id").notNull(),
});
const date = (key: string) =>
  timestamp(key, { withTimezone: true, precision: 3, mode: "string" });
export const academyCourse = pgTable(
  "academy_course",
  {
    organizationId: org(),
    id: id(),
    data: jsonb("data").$type<Omit<Course, "id" | "updatedAt">>().notNull(),
    updatedAt: date("updated_at").defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.id] })],
);
export const academyGrant = pgTable(
  "academy_grant",
  {
    organizationId: org(),
    id: id(),
    courseId: uuid("course_id").notNull(),
    memberId: uuid("member_id"),
    serviceId: text("service_id"),
    startsAt: date("starts_at"),
    endsAt: date("ends_at"),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.id] }),
    unique()
      .on(t.organizationId, t.courseId, t.memberId, t.serviceId)
      .nullsNotDistinct(),
  ],
);
export const academyProgress = pgTable(
  "academy_progress",
  {
    organizationId: org(),
    ...fk(),
    lessonId: uuid("lesson_id").notNull(),
    done: boolean("done").default(false).notNull(),
    seconds: integer("seconds").default(0).notNull(),
    note: text("note").default("").notNull(),
    updatedAt: date("updated_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.organizationId, t.memberId, t.courseId, t.lessonId],
    }),
  ],
);
export const academyCertificate = pgTable(
  "academy_certificate",
  {
    organizationId: org(),
    id: id(),
    ...fk(),
    title: text("title").notNull(),
    student: text("student").notNull(),
    design: jsonb("design").$type<NonNullable<Course["design"]>>(),
    signature: text("signature").default("").notNull(),
    statement: text("statement").default("").notNull(),
    instructor: text("instructor").notNull(),
    minutes: integer("minutes").notNull(),
    issuedAt: date("issued_at").defaultNow().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.id] }),
    unique().on(t.organizationId, t.memberId, t.courseId),
  ],
);
