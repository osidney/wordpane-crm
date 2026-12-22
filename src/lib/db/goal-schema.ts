import {
  pgTable,
  uuid,
  text,
  date,
  jsonb,
  boolean,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { organization } from "./schema";
import type { Allocation } from "@/lib/intelligence-goals";

export const intelligenceGoal = pgTable(
  "intelligence_goal",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    metric: text("metric").notNull(),
    currency: text("currency").notNull(),
    starts: date("starts").notNull(),
    ends: date("ends").notNull(),
    allocations: jsonb("allocations").$type<Allocation[]>().notNull(),
    guidance: boolean("guidance").default(false).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => [
    index("intelligence_goal_org").on(t.organizationId, t.archivedAt, t.ends),
  ],
);
