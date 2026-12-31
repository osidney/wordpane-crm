export * from "./shop-catalog-schema";
import { CHANNEL_ORDER } from "../channels";
import { TEAM_PAUSE_CODES } from "../agent-pause";
import type { UazInteractive } from "@/lib/uazapi-interactive";
import type { IntegrationPermissions } from "@/lib/integration-permissions";
import type { AgentPlaybook } from "@/lib/agent-playbook";
import type { FormMapping } from "@/lib/form-mapping";
import type { EncryptedValue as AsaasEncryptedValue } from "@/lib/crypto";
import type { BillingMethod as AsaasBillingMethod, Environment as AsaasEnvironment } from "@/server/asaas/types";
import {
  bigint,
  bigserial,
  boolean,
  foreignKey,
  check,
  customType,
  index,
  integer,
  numeric,
  jsonb,
  pgTable,
  pgView,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Tiempo: todas las columnas son `timestamp without time zone` y el marco es
 * UTC. Drizzle lo respeta en ambas direcciones; `now()` de los `defaultNow()`
 * solo lo respeta porque la conexión fija `TimeZone: "UTC"`
 * (ver src/lib/db/index.ts). No cambies una columna a `timestamptz` de forma
 * aislada: al leerla Drizzle seguiría añadiéndole "+0000" salvo que también
 * lleve `{ withTimezone: true }`.
 */

/* ============================================================
 * Auth (Better Auth + plugin organization)
 * ============================================================ */

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  activeOrganizationId: text("active_organization_id"),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").unique(),
  logo: text("logo"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  metadata: text("metadata"),
});

export const crmPlatformBranding = pgTable("crm_platform_branding", {
  singleton: boolean("singleton").primaryKey().default(true),
  installationId: uuid("installation_id"),
  revision: bigint("revision", { mode: "number" }).notNull().default(0),
  payloadHash: text("payload_hash"),
  identity: jsonb("identity"),
  logo: customType<{ data: Buffer }>({ dataType: () => "bytea" })("logo"),
  favicon: customType<{ data: Buffer }>({ dataType: () => "bytea" })("favicon"),
}, table => [
  check("crm_platform_branding_singleton_check", sql`${table.singleton}`),
  check("crm_platform_branding_revision_check", sql`${table.revision} >= 0`),
]);

export const crmAccessProfile = pgTable("crm_access_profile", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  policy: jsonb("policy").notNull(),
  version: integer("version").notNull().default(1),
}, p => [uniqueIndex("crm_profile_name").on(p.organizationId, sql`lower(${p.name})`)]);

export const member = pgTable("member", {
  menuOrder: text("menu_order").array().notNull().default(sql`'{}'::text[]`),
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"),
  teamInvitationPending: boolean("team_invitation_pending").notNull().default(false),
  crmProfileId: text("crm_profile_id"),
  crmAccessRevision: integer("crm_access_revision").notNull().default(1),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (m) => [
  unique("member_org_id").on(m.organizationId, m.id),
]);

/** Mensagens privadas da equipe. Não participam das conversas dos clientes. */
export const teamMessage = pgTable("team_message", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull(),
  recipientId: text("recipient_id").notNull(),
  clientId: uuid("client_id").notNull(),
  body: jsonb("body").$type<AsaasEncryptedValue>().notNull(),
  sentAt: timestamp("sent_at").notNull().defaultNow(),
  readAt: timestamp("read_at"),
}, (m) => [
  foreignKey({ name: "team_message_sender", columns: [m.organizationId, m.senderId],
    foreignColumns: [member.organizationId, member.id] }).onDelete("cascade"),
  foreignKey({ name: "team_message_recipient", columns: [m.organizationId, m.recipientId],
    foreignColumns: [member.organizationId, member.id] }).onDelete("cascade"),
  check("team_message_distinct", sql`${m.senderId} <> ${m.recipientId}`),
  unique("team_message_retry").on(m.organizationId, m.senderId, m.recipientId, m.clientId),
  index("team_message_thread").on(m.organizationId, m.senderId, m.recipientId, m.id.desc()),
  index("team_message_unread").on(m.organizationId, m.recipientId, m.senderId).where(sql`${m.readAt} is null`),
]);

/** O ID histórico evita criações duplicadas e preserva o grupo se o criador sair da equipe. */
export const teamGroup = pgTable("team_group", {
  id: uuid("id").defaultRandom().primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  creatorId: text("creator_id").notNull(),
  clientId: uuid("client_id").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (g) => [
  unique("team_group_org_id").on(g.organizationId, g.id),
  unique("team_group_retry").on(g.organizationId, g.creatorId, g.clientId),
]);

export const teamGroupMember = pgTable("team_group_member", {
  organizationId: text("organization_id").notNull(),
  groupId: uuid("group_id").notNull(),
  memberId: text("member_id").notNull(),
}, (m) => [
  primaryKey({ name: "team_group_member_pk", columns: [m.organizationId, m.groupId, m.memberId] }),
  foreignKey({ name: "team_group_member_group", columns: [m.organizationId, m.groupId],
    foreignColumns: [teamGroup.organizationId, teamGroup.id] }).onDelete("cascade"),
  foreignKey({ name: "team_group_member_member", columns: [m.organizationId, m.memberId],
    foreignColumns: [member.organizationId, member.id] }).onDelete("cascade"),
  index("team_group_member_groups").on(m.organizationId, m.memberId, m.groupId),
]);

export const teamGroupMessage = pgTable("team_group_message", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  organizationId: text("organization_id").notNull(),
  groupId: uuid("group_id").notNull(),
  senderId: text("sender_id").notNull(),
  clientId: uuid("client_id").notNull(),
  body: jsonb("body").$type<AsaasEncryptedValue>().notNull(),
  sentAt: timestamp("sent_at").notNull().defaultNow(),
}, (m) => [
  foreignKey({ name: "team_group_message_sender", columns: [m.organizationId, m.groupId, m.senderId],
    foreignColumns: [teamGroupMember.organizationId, teamGroupMember.groupId, teamGroupMember.memberId] }).onDelete("cascade"),
  unique("team_group_message_retry").on(m.organizationId, m.groupId, m.senderId, m.clientId),
  unique("team_group_message_thread").on(m.organizationId, m.groupId, m.id),
]);

export const teamGroupRead = pgTable("team_group_read", {
  organizationId: text("organization_id").notNull(),
  groupId: uuid("group_id").notNull(),
  messageId: bigint("message_id", { mode: "number" }).notNull(),
  memberId: text("member_id").notNull(),
  readAt: timestamp("read_at").notNull().defaultNow(),
}, (r) => [
  primaryKey({ name: "team_group_read_pk", columns: [r.organizationId, r.groupId, r.messageId, r.memberId] }),
  foreignKey({ name: "team_group_read_message", columns: [r.organizationId, r.groupId, r.messageId],
    foreignColumns: [teamGroupMessage.organizationId, teamGroupMessage.groupId, teamGroupMessage.id] }).onDelete("cascade"),
  foreignKey({ name: "team_group_read_member", columns: [r.organizationId, r.groupId, r.memberId],
    foreignColumns: [teamGroupMember.organizationId, teamGroupMember.groupId, teamGroupMember.memberId] }).onDelete("cascade"),
  index("team_group_read_by_member").on(r.organizationId, r.memberId, r.groupId, r.messageId),
]);

export const invitation = pgTable("invitation", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  role: text("role"),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  expiresAt: timestamp("expires_at").notNull(),
  inviterId: text("inviter_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

/* ============================================================
 * Dominio (toda tabla lleva organization_id NOT NULL + índice org-first)
 * ============================================================ */

export const contact = pgTable(
  "contact",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /**
     * Llave de resolución WhatsApp (003): teléfono normalizado (521→52) o
     * `bsuid:<id>` cuando Meta no manda wa_id. Estable de por vida.
     */
    /**
     * 014: canal por el que vive este contacto. Aditivo y con default: toda
     * fila existente sigue significando exactamente lo mismo.
     */
    channel: text("channel", { enum: CHANNEL_ORDER })
      .notNull()
      .default("whatsapp"),
    /**
     * Llave de resolucion. WhatsApp: telefono normalizado (521 a 52) o
     * `bsuid:<id>`. Instagram (014): `ig:<IGSID>`. Estable de por vida.
     * El nombre `wa_identity` se conserva porque es contrato publicado:
     * `/api/bot/context?waIdentity=...` lo recibe y lo devuelve, y hay
     * cerebros externos que dependen de el.
     */
    waIdentity: text("wa_identity").notNull(),
    birthdayKey: integer("birthday_key"),
    directoryProfile: jsonb("directory_profile").$type<AsaasEncryptedValue>(),
    /** Teléfono como ATRIBUTO opcional (003): falta en contactos BSUID. */
    phone: text("phone"),
    /** Business-Scoped User ID si se conoce (003). */
    waUserId: text("wa_user_id"),
    name: text("name").notNull(),
    /**
     * Quién puso este nombre.
     *
     * `perfil` = lo trajo WhatsApp y puede seguir actualizandose solo;
     * `manual` = lo escribio una persona en el CRM y NADIE lo pisa.
     *
     * Existe porque las dos cosas se necesitan a la vez: un contacto que
     * cambia su nombre de WhatsApp tiene que reflejarse (#51), y el operador
     * que renombro a alguien como "Juan - obra Polanco" no puede perder ese
     * trabajo con el siguiente mensaje.
     */
    nameSource: text("name_source", { enum: ["perfil", "manual"] })
      .notNull()
      .default("perfil"),
    notes: text("notes"),
    /**
     * Ficha de calificación que levanta un cerebro externo por
     * `PUT /api/bot/ficha`. Es un objeto libre a propósito: los datos que
     * importan de un lead los define cada negocio (una clínica querrá
     * "tratamiento", una constructora "metros"), y cablearlos como columnas
     * obligaría a migrar el CRM cada vez que alguien cambia su cuestionario.
     * Merge campo a campo; `null` explícito borra la clave.
     */
    ficha: jsonb("ficha").$type<Record<string, unknown>>(),
    /**
     * De dónde salió el prospecto. NULL = nadie la capturó, y entonces la API
     * la deduce. Así no hace falta backfill ni marcar en falso los contactos
     * que ya existían.
     */
    source: text("source", {
      enum: ["anuncio", "organico", "referido", "conocido", "otro"],
    }),
    /**
     * 027 — El agente no le responde a esta persona: clientes, miembros,
     * proveedores — gente a la que el dueño quiere atender él mismo.
     *
     * Vive en el CONTACTO y no solo en la conversación porque un contacto
     * importado todavía no tiene conversación (no se crean hilos vacíos), y
     * porque al eliminar una conversación (026) la siguiente nacería con el
     * agente encendido. La conversación lo hereda al crearse
     * (`getOrCreateConversation`); después manda el interruptor de la Bandeja.
     */
    aiPaused: boolean("ai_paused").notNull().default(false),
    archivedAt: timestamp("archived_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // 014: el canal entra en la llave. Sin el, un IGSID que coincidiera con
    // un telefono normalizado mezclaria dos personas en silencio.
    uniqueIndex("contact_org_channel_identity_uq").on(
      t.organizationId,
      t.channel,
      t.waIdentity
    ),
    index("contact_org_wa_user_id_idx").on(t.organizationId, t.waUserId),
    index("contact_org_name_idx").on(t.organizationId, t.name),
  ]
);

export const pipelineStage = pgTable(
  "pipeline_stage",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    funnelId: text("funnel_id").notNull().default("principal"),
    color: text("color"),
    emoji: text("emoji"),
    /** open = etapa normal · won / lost = anclas no borrables */
    kind: text("kind", { enum: ["open", "won", "lost"] })
      .notNull()
      .default("open"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("stage_org_pos_idx").on(t.organizationId, t.position)]
);

export const lead = pgTable(
  "lead",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    isPrimary: boolean("is_primary").notNull().default(true),
    dealTitle: text("deal_title"),
    serviceName: text("service_name"),
    dealCycle: text("deal_cycle", { enum: ["once", "monthly"] }).notNull().default("once"),
    dealOwnerId: text("deal_owner_id").references(() => member.id, { onDelete: "set null" }),
    dealRequestId: text("deal_request_id"),
    portalShared: boolean("portal_shared").notNull().default(false),
    serviceState: text("service_state", { enum: ["active", "paused", "ended"] }).notNull().default("active"),
    stageId: text("stage_id")
      .notNull()
      .references(() => pipelineStage.id),
    position: integer("position").notNull().default(0),
    /**
     * Monto de la negociación en CENTAVOS ENTEROS. NULL = nadie lo capturó, que
     * no es lo mismo que cero: un trato sin monto no vale $0, simplemente no se
     * sabe, y el tablero lo dice con palabras en vez de sumar un cero.
     */
    amountCents: integer("amount_cents"),
    /** Moneda del monto; la del negocio al capturarlo (Ajustes → Marca). */
    currency: text("currency"),
    /**
     * Prioridad de cierre. NULL = nadie la ha decidido, que NO es lo mismo que
     * "media": nada la escribe automáticamente, así que el dueño puede confiar
     * en que lo que ve es lo que él puso.
     */
    priority: text("priority", { enum: ["alta", "media", "baja"] }),
    adOrigin: jsonb("ad_origin").$type<Record<string,string>>(),
    removedFromFunnelAt: timestamp("removed_from_funnel_at"),
    nextAction: text("next_action"),
    nextDue: timestamp("next_due"),
    nextOwner: text("next_owner").references(() => member.id, { onDelete: "set null" }),
    reminderMinutes: integer("reminder_minutes").default(15),
    reminderSeenVersion: integer("reminder_seen_version"),
    nextVersion: integer("next_version").notNull().default(0),
    priorityUpdatedAt: timestamp("priority_updated_at"),
    lastActivityAt: timestamp("last_activity_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lead_contact_uq").on(t.contactId).where(sql`is_primary`),
    uniqueIndex("lead_org_request_uq").on(t.organizationId, t.dealRequestId),
    uniqueIndex("lead_org_contact_id_uq").on(t.organizationId, t.contactId, t.id),
    index("lead_org_due").on(t.organizationId, t.nextDue),
    index("lead_org_stage_idx").on(t.organizationId, t.stageId, t.position),
  ]
);

// The earliest action stays on lead for existing integrations.
export const leadPendingAction = pgTable("lead_pending_action", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  leadId: text("lead_id").notNull().references(() => lead.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  due: timestamp("due"),
  owner: text("owner_id").references(() => member.id, { onDelete: "set null" }),
  reminderMinutes: integer("reminder_minutes"),
  seen: boolean("seen").notNull().default(false),
}, t => [
  index("pending_lead_due").on(t.organizationId, t.leadId, t.due),
  index("pending_owner_due").on(t.organizationId, t.owner, t.due),
]);

export const leadOpenAction = pgView("lead_open_action", {
  id: text("id").notNull(),
  leadId: text("lead_id").notNull(),
  organizationId: text("organization_id").notNull(),
  contactId: text("contact_id").notNull(),
  nextAction: text("next_action").notNull(),
  nextDue: timestamp("next_due"),
  nextOwner: text("next_owner"),
  reminderMinutes: integer("reminder_minutes"),
  nextVersion: integer("next_version").notNull(),
  reminderSeenVersion: integer("reminder_seen_version"),
}).existing();

export const formAnswer = pgTable("form_answer",{
 id:text("id").primaryKey(),
 organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
 hookId:text("hook_id").notNull().references(()=>formHook.id,{onDelete:"cascade"}),
 content:jsonb("content").$type<AsaasEncryptedValue>().notNull(),
 fingerprint:text("fingerprint").notNull(),
 leadId:text("lead_id").references(()=>lead.id,{onDelete:"set null"}),
 createdAt:timestamp("created_at").notNull().defaultNow()
},t=>[index("form_answer_recent").on(t.organizationId,t.hookId,t.createdAt)]);
export const formHook = pgTable("form_hook", {
  draft:jsonb("draft").$type<import("@/lib/form-studio").Design>(),
  published:jsonb("published").$type<import("@/lib/form-studio").Design>(),
  views:integer("views").notNull().default(0),
  revision:integer("revision").notNull().default(0),
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  entryStage: text("entry_stage").references(()=>pipelineStage.id),
  mapping: jsonb("mapping").$type<FormMapping>().notNull().default({}),
  ownerId: text("owner_id").references(() => member.id, {onDelete:"set null"}),
  minutes: integer("minutes").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
export const formReceipt = pgTable("form_receipt", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  hookId: text("hook_id").notNull().references(() => formHook.id, {onDelete:"cascade"}),
  fingerprint: text("fingerprint").notNull(),
  review: jsonb("review").$type<AsaasEncryptedValue>(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [primaryKey({columns:[t.hookId,t.fingerprint]})]);

export const leadActivity = pgTable("lead_activity", {
  id: text("id").primaryKey(),
  leadId: text("lead_id").notNull().references(() => lead.id, { onDelete: "cascade" }),
  actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
  kind: text("kind", { enum: ["note", "scheduled", "updated", "completed"] }).notNull(),
  body: text("body").notNull(),
  due: timestamp("due"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, t => [index("lead_activity_time").on(t.leadId, t.createdAt)]);

/**
 * Bitácora de movimientos de etapa: append-only. Nada se actualiza ni se borra;
 * corregir un dato es agregar un movimiento nuevo.
 *
 * Es el cimiento de todo lo histórico: sin ella el CRM solo sabe dónde está
 * cada lead HOY, y "¿cuánto cerré en julio?" no tiene respuesta.
 *
 * Regla dura: la ÚNICA puerta que escribe aquí —y que escribe `lead.stage_id`—
 * es `src/server/leads/stage-history.ts`. Un unit test de vigilancia falla si
 * aparece otra escritura, porque un camino que mueva el lead sin registrar el
 * evento no truena: solo hace que las gráficas mientan meses después.
 */
export const leadStageEvent = pgTable(
  "lead_stage_event",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    leadId: text("lead_id")
      .notNull()
      .references(() => lead.id, { onDelete: "cascade" }),
    /** Denormalizado a propósito: casi toda agregación cruza con el contacto,
     *  y el join extra se pagaría en cada consulta. */
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    /** NULL = el lead nació en `toStage` (evento de creación). */
    fromStageId: text("from_stage_id").references(() => pipelineStage.id, {
      onDelete: "set null",
    }),
    fromStageName: text("from_stage_name"),
    toStageId: text("to_stage_id").references(() => pipelineStage.id, {
      onDelete: "set null",
    }),
    /** Snapshots: sobreviven al renombre y al borrado de la etapa, para que
     *  reorganizar el tablero de hoy no reescriba el embudo del pasado. */
    toStageName: text("to_stage_name").notNull(),
    toStageKind: text("to_stage_kind", { enum: ["open", "won", "lost"] })
      .notNull()
      .default("open"),
    /** Cuándo PASÓ (no cuándo se registró). */
    occurredAt: timestamp("occurred_at").notNull().defaultNow(),
    /** NULL = no lo movió una persona (bot, sistema, migración). */
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    source: text("source", {
      enum: ["dueno", "bot", "sistema", "migracion"],
    })
      .notNull()
      .default("dueno"),
    /** true = fecha SEMBRADA en la migración, no observada. Cuenta para los
     *  totales pero jamás para promedios de tiempo. */
    approximate: boolean("approximate").notNull().default(false),
    agentSnapshot: jsonb("agent_snapshot").$type<import("@/lib/stage-agent").StageAgent>(),
    lossReason: text("loss_reason", {
      enum: [
        "precio",
        "no_es_perfil",
        "sin_presupuesto",
        "eligio_otro",
        "nunca_contesto",
        "otro",
      ],
    }),
    lossNote: text("loss_note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("lse_org_occurred_idx").on(t.organizationId, t.occurredAt),
    index("lse_lead_occurred_idx").on(t.leadId, t.occurredAt),
    index("lse_org_kind_occurred_idx").on(
      t.organizationId,
      t.toStageKind,
      t.occurredAt
    ),
    // Perder un trato sin motivo es imposible a nivel de BASE, no por
    // disciplina de cada ruta. La excepción es la siembra de la migración: no
    // puede inventar un motivo que nadie capturó.
    check(
      "lse_loss_reason_ck",
      sql`${t.toStageKind} <> 'lost' OR ${t.approximate} = true OR ${t.lossReason} IS NOT NULL`
    ),
  ]
);

export const conversation = pgTable(
  "conversation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    /** Conversación del Laboratorio: jamás toca la API de WhatsApp. */
    isTest: boolean("is_test").notNull().default(false),
    /**
     * 014: canal de la conversacion. Denormalizado del contacto a proposito:
     * el ruteo de salida y el filtro de la bandeja lo leen en cada mensaje.
     */
    channel: text("channel", { enum: CHANNEL_ORDER })
      .notNull()
      .default("whatsapp"),
    /**
     * 014: identificador del hilo en la plataforma de origen. Zernio entrega
     * un conversationId opaco ("no asumas su formato") que hace falta para
     * responder; WhatsApp no lo necesita y queda null.
     */
    channelThreadRef: text("channel_thread_ref"),
    aiEnabled: boolean("ai_enabled").notNull().default(true),
    handoffAt: timestamp("handoff_at"),
    handoffReason: text("handoff_reason", {
      // 008: manual_reply = una persona del negocio respondió (068: desde el
      // teléfono o desde la Bandeja).
      // hostilidad = el lead se puso agresivo y el agente se retiró.
      enum: [
        "cliente",
        "modelo",
        "error",
        "ventana",
        "hostilidad",
        "manual_reply",
        // 075: el turno quedó sin contestar aunque se relanzó dos veces.
        "sin_respuesta",
        ...TEAM_PAUSE_CODES,
      ],
    }),
    archived: boolean("archived").notNull().default(false),
    messageSignatureEnabled: boolean("message_signature_enabled").notNull().default(false),
    lastInboundAt: timestamp("last_inbound_at"),
    assigneeId: text("assignee_id").references(() => member.id, {onDelete:"set null"}),
    lastMessageAt: timestamp("last_message_at"),
    unreadCount: integer("unread_count").notNull().default(0),
    /**
     * 076 — Fin de una pausa manual de la IA con duración («1 hora», «hasta
     * mañana»). NULL con la IA apagada = pausa indefinida. Al vencer no pasa
     * nada solo: la IA vuelve cuando el cliente escribe (`reactivacion.ts`).
     */
    aiPausedUntil: timestamp("ai_paused_until"),
    /**
     * 076 — La última vez que una PERSONA del equipo le escribió al cliente,
     * por cualquier camino: la Bandeja (texto, adjunto, plantilla, reenvío,
     * también por la API v1) o el eco del teléfono en coexistencia. Lo
     * automático (la IA, los recordatorios, lo que registra una integración)
     * no cuenta. Es lo que mide «el equipo lleva N horas sin escribir»: el
     * origen del mensaje no basta, porque un recordatorio sale como operador.
     */
    lastTeamOutAt: timestamp("last_team_out_at"),
    feedbackClosedAt: timestamp("feedback_closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    // Una conversación real por contacto; las de prueba no compiten.
    uniqueIndex("conversation_org_contact_real_uq")
      .on(t.organizationId, t.contactId)
      .where(sql`${t.isTest} = false`),
    index("conversation_org_last_idx").on(t.organizationId, t.lastMessageAt),
  ]
);

/**
 * 076 — Cada vez que la IA volvió SOLA a una conversación en pausa.
 *
 * El hilo lo pinta («La IA volvió a atender (24 h sin respuesta del equipo)»)
 * junto con la pausa que terminó: al volver, `handoff_at` se borra y sin esta
 * fila el hilo ya no diría que hubo una persona. Solo ids, horas y motivos.
 */
export const iaVuelta = pgTable(
  "ia_vuelta",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /** sin_equipo = pasaron N horas sin que el equipo escribiera; pausa_vencida = terminó la pausa con fecha. */
    motivo: text("motivo", { enum: ["sin_equipo", "pausa_vencida"] }).notNull(),
    /** Las N horas del ajuste cuando volvió por `sin_equipo`. */
    horas: integer("horas"),
    /** El traspaso que terminó (`handoff_at`/`handoff_reason`), si había uno. */
    pausadaDesde: timestamp("pausada_desde"),
    motivoPausa: text("motivo_pausa"),
    occurredAt: timestamp("occurred_at").notNull().defaultNow(),
  },
  (t) => [index("ia_vuelta_org_conv_idx").on(t.organizationId, t.conversationId, t.occurredAt)]
);

export const message = pgTable(
  "message",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /** ID de WhatsApp — UNIQUE (idempotencia). Nullable en salientes de prueba. */
    waMessageId: text("wa_message_id").unique(),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    type: text("type").notNull().default("text"),
    text: text("text"),
    status: text("status", {
      enum: ["pending", "sent", "delivered", "read", "failed"],
    })
      .notNull()
      .default("pending"),
    error: text("error"),
    groupSenderName: text("group_sender_name"),
    groupSenderIds: text("group_sender_ids").array(),
    aiVoiceReplyKey: text("ai_voice_reply_key"),
    agentTrace: jsonb("agent_trace").$type<import("@/lib/types").AgentTrace>(),
    aiGenerated: boolean("ai_generated").notNull().default(false),
    /**
     * 008 — Origen del saliente: IA (bot), operador del CRM, manual desde la
     * app de WhatsApp Business del teléfono (echo), o plantilla. En entrantes
     * queda el default y la UI lo ignora.
     */
    origin: text("origin", {
      enum: ["ai", "operator", "manual", "template"],
    })
      .notNull()
      .default("operator"),
    /** 008 — Adjunto del mensaje (imagen, doc, ubicación…), si lo hay. */
    mediaAssetId: text("media_asset_id").references(() => mediaAsset.id, {
      onDelete: "set null",
    }),
    /**
     * 039 — `wamid` del mensaje al que responde (cita). Sin FK: el citado
     * puede no estar en el CRM; se resuelve al leer (`inbox/quotes.ts`).
     */
    replyToWaMessageId: text("reply_to_wa_message_id"),
    /**
     * 074 — Hora (según Meta) de la última edición; NULL = nunca se editó.
     * Hoy solo las manda WhatsApp en coexistencia (`type: "edit"`).
     */
    interactiveReplyId: text("interactive_reply_id"),
    feedbackOperatorId: text("feedback_operator_id").references(() => member.id, { onDelete: "set null" }),
    editedAt: timestamp("edited_at"),
    /** 074 — El texto (o pie) con el que llegó, antes de la primera edición. */
    originalText: text("original_text"),
    interactivePreview: jsonb("interactive_preview").$type<import("@/lib/uazapi-interactive").InteractivePreview>(),
    waTimestamp: timestamp("wa_timestamp"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("message_org_conv_idx").on(
      t.organizationId,
      t.conversationId,
      t.createdAt
    ),
  ]
);

/**
 * 008 — Adjuntos: archivo (imagen/video/audio/documento/sticker) copiado al
 * volumen local (`MEDIA_DIR`) o contenido estructurado (location/contacts) en
 * `payload`. Meta expira sus archivos (~30 días): el disco propio es la
 * fuente durable (constitución II: sin S3/R2).
 */
export const mediaAsset = pgTable(
  "media_asset",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: [
        "image",
        "video",
        "audio",
        "document",
        "sticker",
        "location",
        "contacts",
      ],
    }).notNull(),
    /** media id de Graph (entrantes/salientes subidos); NULL en location/contacts. */
    waMediaId: text("wa_media_id"),
    mimeType: text("mime_type"),
    fileName: text("file_name"),
    fileSize: integer("file_size"),
    caption: text("caption"),
    /** location {latitude, longitude, name?, address?} o contacts (subset). */
    payload: jsonb("payload"),
    /** Ruta relativa dentro de MEDIA_DIR; NULL si aún no descargado o no aplica. */
    storagePath: text("storage_path"),
    fetchStatus: text("fetch_status", {
      enum: ["available", "pending", "failed"],
    })
      .notNull()
      .default("pending"),
    fetchError: text("fetch_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("media_asset_org_idx").on(t.organizationId, t.createdAt),
    index("media_asset_wa_media_idx").on(t.waMediaId),
  ]
);

export const metaCredentials = pgTable(
  "meta_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    wabaId: text("waba_id").notNull(),
    /**
     * 065 — La Cuenta de mensajes del split de 2026: donde viven las
     * plantillas y el método de pago. `waba_id` sigue siendo la Cuenta de
     * WhatsApp (la del número). Nula = instancia de una sola ID, como antes.
     */
    messagingAccountId: text("messaging_account_id"),
    phoneNumberId: text("phone_number_id").notNull(),
    displayPhoneNumber: text("display_phone_number"),
    verifiedName: text("verified_name"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("meta_credentials_org_uq").on(t.organizationId),
    // El webhook enruta por phone_number_id: debe ser único en la instancia.
    uniqueIndex("meta_credentials_phone_uq").on(t.phoneNumberId),
  ]
);

/**
 * 014 - Credenciales del canal de Instagram. Tabla explicita (no un jsonb
 * generico) porque unas credenciales tienen forma fija y conocida: asi
 * conservan tipado e indices. El token se cifra con los mismos helpers que el
 * de WhatsApp; un segundo mecanismo de cifrado seria un segundo mecanismo que
 * auditar.
 */
export const instagramCredentials = pgTable(
  "instagram_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** De donde vienen los mensajes: API unificada o app propia de Meta. */
    source: text("source", { enum: ["zernio", "meta"] }).notNull(),
    /** IG_ID del perfil profesional: por el enruta el webhook. */
    igUserId: text("ig_user_id").notNull(),
    /** Zernio: accountId de la cuenta conectada. Meta directo: null. */
    accountRef: text("account_ref"),
    username: text("username"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * 030 — Obsoleta: el secreto iba en claro. Nada la escribe; el arranque
     * la cifra en las columnas de abajo y la deja en nulo. Se quita en una
     * versión mayor (spec 030, D6).
     */
    webhookSecret: text("webhook_secret"),
    /** 030 — Secreto HMAC de las entregas de Zernio, cifrado como el token. */
    webhookSecretCipher: text("webhook_secret_cipher"),
    webhookSecretIv: text("webhook_secret_iv"),
    webhookSecretTag: text("webhook_secret_tag"),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("instagram_credentials_org_uq").on(t.organizationId),
    uniqueIndex("instagram_credentials_ig_user_uq").on(t.igUserId),
    index("instagram_credentials_account_ref_idx").on(t.accountRef),
  ]
);

/**
 * 017 — Credenciales del canal de Messenger: la página de Facebook y su token
 * de acceso, cifrado con el mismo AES-256-GCM que los demás. Tabla propia y
 * explícita, como la de Instagram: unas credenciales tienen forma fija y
 * conocida, y esconderlas en un jsonb perdería el tipado y los índices.
 */
export const messengerCredentials = pgTable(
  "messenger_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** De donde vienen los mensajes: API unificada o app propia de Meta. */
    source: text("source", { enum: ["zernio", "meta"] })
      .notNull()
      .default("meta"),
    /**
     * ID de la página de Facebook: por él enruta el webhook de Meta
     * (`entry[].id`). En modo Zernio puede no conocerse — ahí enruta
     * `account_ref` — así que es opcional.
     */
    pageId: text("page_id"),
    pageName: text("page_name"),
    /** Zernio: accountId de la cuenta conectada. Meta directo: null. */
    accountRef: text("account_ref"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * 030 — Obsoleta: el secreto iba en claro. Nada la escribe; el arranque
     * la cifra en las columnas de abajo y la deja en nulo. Se quita en una
     * versión mayor (spec 030, D6).
     */
    webhookSecret: text("webhook_secret"),
    /** 030 — Secreto HMAC de las entregas de Zernio, cifrado como el token. */
    webhookSecretCipher: text("webhook_secret_cipher"),
    webhookSecretIv: text("webhook_secret_iv"),
    webhookSecretTag: text("webhook_secret_tag"),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("messenger_credentials_org_uq").on(t.organizationId),
    uniqueIndex("messenger_credentials_page_uq").on(t.pageId),
    index("messenger_credentials_account_ref_idx").on(t.accountRef),
  ]
);

/**
 * 022 — Credenciales del canal de TikTok.
 *
 * TikTok no abre su API de mensajes a una app propia como hace Meta: llega por
 * la API unificada de Zernio. `source` existe, con un solo valor, para que una
 * fuente futura no pida otra migración (mismo patrón que
 * `messenger_credentials`).
 */
export const tiktokCredentials = pgTable(
  "tiktok_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    source: text("source", { enum: ["zernio"] }).notNull().default("zernio"),
    /** `accountId` de la cuenta en Zernio: por él enruta el webhook. */
    accountRef: text("account_ref").notNull(),
    /** Usuario de TikTok, solo para enseñarlo en Ajustes. */
    username: text("username"),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * 030 — Obsoleta: el secreto iba en claro. Nada la escribe; el arranque
     * la cifra en las columnas de abajo y la deja en nulo. Se quita en una
     * versión mayor (spec 030, D6).
     */
    webhookSecret: text("webhook_secret"),
    /** 030 — Secreto HMAC de las entregas de Zernio, cifrado como el token. */
    webhookSecretCipher: text("webhook_secret_cipher"),
    webhookSecretIv: text("webhook_secret_iv"),
    webhookSecretTag: text("webhook_secret_tag"),
    status: text("status", { enum: ["connected", "reconnect_required"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("tiktok_credentials_org_uq").on(t.organizationId),
    uniqueIndex("tiktok_credentials_account_ref_uq").on(t.accountRef),
  ]
);

export const agentProfile = pgTable(
  "agent_profile",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    name: text("name").notNull().default("Elo"),
    tone: text("tone"),
    instructions: text("instructions"),
    playbook: jsonb("playbook").$type<AgentPlaybook>().notNull().default({}),
    escalationRules: text("escalation_rules"),
    greeting: text("greeting"),
    /**
     * 076 — Tras cuántas horas sin que el equipo escriba la IA vuelve sola a
     * una conversación en pausa, cuando el cliente escribe. NULL = nunca.
     * Sin default en la base a propósito: la instalación que actualiza queda
     * en «nunca»; un perfil nuevo nace con 24 (`HORAS_REACTIVACION_NUEVAS`).
     */
    reactivateAfterHours: integer("reactivate_after_hours"),
    responseCadence: text("response_cadence", { enum: ["natural", "immediate"] }).notNull().default("natural"),
    /** 034 — El rol del agente (`src/lib/agent-roles.ts`). */
    role: text("role").notNull().default("calificador"),
    /**
     * 034 — Las herramientas encendidas, por clave del catálogo. `null` =
     * todas: lo que tiene una instalación que actualiza.
     */
    tools: jsonb("tools").$type<string[]>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("agent_profile_org_uq").on(t.organizationId)]
);

export const kbEntry = pgTable(
  "kb_entry",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["qa", "block"] }).notNull(),
    question: text("question"),
    answer: text("answer"),
    content: text("content"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("kb_org_idx").on(t.organizationId)]
);

export const template = pgTable(
  "template",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    language: text("language").notNull(),
    category: text("category").notNull(),
    body: text("body").notNull(),
    status: text("status", {
      enum: ["draft", "pending", "approved", "rejected"],
    })
      .notNull()
      .default("draft"),
    rejectionReason: text("rejection_reason"),
    waTemplateId: text("wa_template_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("template_org_name_lang_uq").on(
      t.organizationId,
      t.name,
      t.language
    ),
  ]
);

export const agentTestRun = pgTable(
  "agent_test_run",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["running", "done", "failed"] })
      .notNull()
      .default("running"),
    score: integer("score"),
    error: text("error"),
    startedAt: timestamp("started_at").notNull().defaultNow(),
    finishedAt: timestamp("finished_at"),
  },
  (t) => [
    // Lock de concurrencia en BD: máximo 1 corrida activa por organización.
    uniqueIndex("test_run_org_running_uq")
      .on(t.organizationId)
      .where(sql`${t.status} = 'running'`),
    index("test_run_org_idx").on(t.organizationId, t.startedAt),
  ]
);

/* ============================================================
 * 015 — Motor de agenda (detrás de la bandera AGENDA)
 *
 * Las tablas se crean SIEMPRE, encendida o apagada la bandera: una tabla
 * vacía es inerte, y a cambio todas las instancias del mundo comparten la
 * misma estructura y la misma cadena de migraciones (ADR-001).
 * ============================================================ */

/** Configuración de la agenda del negocio: una fila por organización. */
export const calendarSettings = pgTable(
  "calendar_settings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** `{"mon":[{"start":"09:00","end":"18:00"}]}` — hora de PARED, no UTC. */
    reminderMinutes: integer("reminder_minutes").array().notNull().default([]),
    meetingNotices: jsonb("meeting_notices").notNull().default({}),
    weeklyHours: jsonb("weekly_hours").notNull(),
    slotMinutes: integer("slot_minutes").notNull().default(30),
    bufferMinutes: integer("buffer_minutes").notNull().default(0),
    minNoticeHours: integer("min_notice_hours").notNull().default(2),
    maxDaysAhead: integer("max_days_ahead").notNull().default(7),
    timezone: text("timezone").notNull().default("America/Sao_Paulo"),
    /**
     * Cómo se entrega la reunión. `enlace-fijo` no habla con nadie: es el
     * default y la razón de que encender la agenda no exija terceros.
     * Un fork agrega el suyo al catálogo del código sin tocar esta columna.
     */
    connector: text("connector").notNull().default("enlace-fijo"),
    googleVisibility: text("google_visibility").notNull().default("busy"),
    /** Sala fija del conector `enlace-fijo`; null ⇒ citas sin link. */
    meetingLink: text("meeting_link"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("calendar_settings_org_uq").on(t.organizationId)]
);

/**
 * La cita. Una sola tabla para sesiones y bloqueos manuales: un bloqueo es
 * una cita sin contacto que ocupa agenda igual.
 */
export const booking = pgTable(
  "booking",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["session", "block"] })
      .notNull()
      .default("session"),
    status: text("status", {
      enum: ["agendada", "realizada", "no_show", "cancelada"],
    })
      .notNull()
      .default("agendada"),
    source: text("source", { enum: ["manual", "ai"] })
      .notNull()
      .default("manual"),
    contactId: text("contact_id").references(() => contact.id, {
      onDelete: "cascade",
    }),
    conversationId: text("conversation_id").references(() => conversation.id, {
      onDelete: "set null",
    }),
    leadId: text("lead_id").references(() => lead.id, { onDelete: "set null" }),
    /** Instante UTC. El horario semanal es de pared; esto ya está resuelto. */
    scheduledAt: timestamp("scheduled_at").notNull(),
    title: text("title"),
    creatorUserId: text("creator_user_id").references(() => user.id, { onDelete: "set null" }),
    customerReminders: boolean("customer_reminders").default(true).notNull(),
    noticeContext: jsonb("notice_context").$type<{origin:string;limits?:import("@/server/agenda/agent-booking").BookingLimits}>(),
    noticeReady: boolean("notice_ready").notNull().default(false),
    rescheduledAt: timestamp("rescheduled_at"),
    noticeSequence: integer("notice_sequence").notNull().default(0),
    noticeInline: boolean("notice_inline").notNull().default(false),
    hostName: text("host_name"),
    reminderEmail: jsonb("reminder_email").$type<{accountId:string;thread:string;parent:string}>(),
    attendance: text("attendance"),
    calendarDeleteDue: timestamp("calendar_delete_due"),
    /** Capturada al crear: cambiar la configuración no reescribe el pasado. */
    durationMinutes: integer("duration_minutes").notNull(),
    /**
     * Con qué conector nació la ENTREGA. Reprogramar y cancelar hablan con
     * ESTE, no con el activo: si el negocio cambia de proveedor, las citas ya
     * confirmadas siguen viviendo donde se crearon.
     */
    connector: text("connector"),
    /** Id de la reunión/evento en el proveedor; null en `enlace-fijo`. */
    externalRef: text("external_ref"),
    /**
     * El link que se le dio al cliente. Se COPIA, no se lee de la
     * configuración: la cita es un hecho histórico, no una vista del presente.
     */
    meetingLink: text("meeting_link"),
    /**
     * El proveedor falló al crear la reunión. La cita existe igual —un tercero
     * caído no cuesta la conversión— y el operador reintenta desde "Citas".
     */
    linkPending: boolean("link_pending").notNull().default(false),
    /** Conversación del Laboratorio: jamás llama a un conector real. */
    isTest: boolean("is_test").notNull().default(false),
    notes: text("notes"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("booking_org_when_idx").on(t.organizationId, t.scheduledAt),
    index("booking_org_status_idx").on(t.organizationId, t.status),
    /**
     * Anti doble-booking ATÓMICO. La re-validación al confirmar deja una
     * ventana entre leer y escribir; esto la cierra en la BASE: dos
     * confirmaciones simultáneas del mismo instante no pueden ganar las dos, y
     * la perdedora recibe un 23505 que el servicio traduce a `slot_taken` con
     * alternativas frescas. Las citas de prueba quedan fuera: no consumen la
     * agenda real.
     */
    uniqueIndex("booking_org_active_slot_uq")
      .on(t.organizationId, t.scheduledAt)
      .where(
        sql`${t.status} in ('agendada','realizada') and ${t.isTest} = false`
      ),
  ]
);

export const meetingNotice = pgTable("meeting_notice", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  bookingId: text("booking_id").notNull().references(() => booking.id, {onDelete:"cascade"}),
  sequence: integer("sequence").notNull(),
  scheduledAt: timestamp("scheduled_at").notNull(),
  kind: text("kind").notNull(),
  channel: text("channel").notNull(),
  minutes: integer("minutes").notNull().default(0),
  status: text("status").notNull().default("pending"),
  detail: text("detail"),
  due: timestamp("due").notNull().defaultNow(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, t => [
  primaryKey({columns:[t.organizationId,t.bookingId,t.sequence,t.kind,t.channel,t.minutes]}),
  index("meeting_notice_due_idx").on(t.status,t.due),
]);

/**
 * La memoria de lo ofrecido. Es lo que hace verificable el requisito
 * innegociable: sin fila aquí, no hay reserva.
 *
 * Vive en el CRM y no en quien conduce la conversación porque WordPane CRM promete
 * "conecta TU propio cerebro": con la garantía del lado del cliente, cualquier
 * cerebro podría reservar un instante que jamás se ofreció y el CRM lo
 * aceptaría.
 */
export const offeredSlot = pgTable(
  "offered_slot",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    startUtc: timestamp("start_utc").notNull(),
    /** La etiqueta EXACTA que se le mostró al cliente. */
    label: text("label").notNull(),
    offeredAt: timestamp("offered_at").notNull().defaultNow(),
  },
  (t) => [index("offered_slot_conv_idx").on(t.conversationId, t.startUtc)]
);

/**
 * Credenciales del conector Zoom (app Server-to-Server del propio negocio).
 * Tabla explícita como las de WhatsApp e Instagram: unas credenciales tienen
 * forma fija y conocida, y así conservan tipado e índices. El secreto se cifra
 * con los mismos helpers; un segundo mecanismo sería otro que auditar.
 */
export const zoomCredentials = pgTable(
  "zoom_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    clientId: text("client_id").notNull(),
    secretCipher: text("secret_cipher").notNull(),
    secretIv: text("secret_iv").notNull(),
    secretTag: text("secret_tag").notNull(),
    /** `error` SE ESCRIBE cuando el proveedor rechaza la autenticación. */
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("zoom_credentials_org_uq").on(t.organizationId)]
);

/**
 * Credenciales del conector Google (Calendar + Meet), de la app de Google
 * Cloud del propio negocio. DOS secretos cifrados: el client secret y el
 * refresh token pegado una sola vez.
 */
export const googleCredentials = pgTable(
  "google_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientId: text("client_id").notNull(),
    clientSecretCipher: text("client_secret_cipher").notNull(),
    clientSecretIv: text("client_secret_iv").notNull(),
    clientSecretTag: text("client_secret_tag").notNull(),
    refreshTokenCipher: text("refresh_token_cipher").notNull(),
    refreshTokenIv: text("refresh_token_iv").notNull(),
    refreshTokenTag: text("refresh_token_tag").notNull(),
    calendarId: text("calendar_id").notNull().default("primary"),
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("google_credentials_org_uq").on(t.organizationId)]
);

export const agentTestCase = pgTable(
  "agent_test_case",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    runId: text("run_id")
      .notNull()
      .references(() => agentTestRun.id, { onDelete: "cascade" }),
    persona: text("persona").notNull(),
    conversationId: text("conversation_id").references(() => conversation.id, {
      onDelete: "set null",
    }),
    transcript: jsonb("transcript"),
    veredicto: text("veredicto", { enum: ["verde", "amarillo", "rojo"] }),
    hallazgos: jsonb("hallazgos"),
    status: text("status", {
      enum: ["pending", "running", "done", "judge_failed", "agent_failed"],
    })
      .notNull()
      .default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("test_case_run_idx").on(t.runId)]
);

/* ============================================================
 * 016 — Atribución de anuncios y Conversions API
 * (detrás de la bandera ATRIBUCION)
 * ============================================================ */

/**
 * De qué anuncio vino una conversación. El primer referral gana: el UNIQUE de
 * abajo es lo que vuelve idempotente la captura ante los reintentos de Meta,
 * en vez de un "consulta y luego inserta" que dos webhooks simultáneos
 * ganarían los dos.
 */
export const adAttribution = pgTable(
  "ad_attribution",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contact.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /**
     * El identificador del clic en el anuncio. Es la llave de TODO: sin él no
     * hay nada que reportarle a Meta. Nullable porque hay referrals sin clid,
     * y porque sin la bandera ATRIBUCION no se guarda (018): el origen del
     * anuncio se ve siempre, el identificador de clic solo si se atribuye.
     */
    ctwaClid: text("ctwa_clid"),
    sourceId: text("source_id"),
    sourceType: text("source_type"),
    sourceUrl: text("source_url"),
    headline: text("headline"),
    body: text("body"),
    mediaType: text("media_type"),
    /**
     * 018 — La imagen del creativo, copiada del CDN de Meta (su URL caduca en
     * días). Compartida por todas las conversaciones del mismo `source_id`: se
     * descarga una vez por anuncio. Borrar el adjunto deja la fila sin imagen,
     * no apuntando a nada.
     */
    imageAssetId: text("image_asset_id").references(() => mediaAsset.id, {
      onDelete: "set null",
    }),
    /**
     * El referral recortado a sus claves conocidas (018: con cotas de tamaño,
     * y sin `ctwa_clid` si la bandera estaba apagada). Es la póliza contra
     * "Meta agregó un campo", y de aquí se vuelve a leer la URL de la imagen
     * cuando hay que reparar la copia.
     */
    raw: jsonb("raw").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("ad_attribution_org_conversation_uq").on(
      t.organizationId,
      t.conversationId
    ),
    index("ad_attribution_org_contact_idx").on(t.organizationId, t.contactId),
    // 018 — la imagen ya guardada de un anuncio, y a qué filas asignarla.
    index("ad_attribution_org_source_idx").on(t.organizationId, t.sourceId),
  ]
);

/**
 * Cada intento de reportarle un desenlace a Meta. Las filas `skipped` no son
 * basura: son la respuesta a "¿por qué este lead no aparece en Meta?", que sin
 * ellas se contesta adivinando.
 */
export const conversionEvent = pgTable(
  "conversion_event",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    attributionId: text("attribution_id").references(() => adAttribution.id, {
      onDelete: "set null",
    }),
    /** Nombre del catálogo de Meta tal cual (`QualifiedLead`, `Purchase`). */
    eventName: text("event_name").notNull(),
    status: text("status", { enum: ["pending", "sent", "failed", "skipped"] })
      .notNull()
      .default("pending"),
    /** Motivo legible: por qué se omitió, o qué contestó Meta. */
    error: text("error"),
    /**
     * Acuse del envío. Es la única referencia que Meta pide para rastrear un
     * evento de su lado; sin persistirla, un `sent` no se puede reclamar.
     */
    fbTraceId: text("fb_trace_id"),
    sentAt: timestamp("sent_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    // El dedup ES este índice: la fila se inserta ANTES de hablar con Meta y
    // con ON CONFLICT DO NOTHING. Dos movimientos simultáneos del mismo lead
    // no pueden mandar dos compras.
    uniqueIndex("conversion_event_org_conv_name_uq").on(
      t.organizationId,
      t.conversationId,
      t.eventName
    ),
    index("conversion_event_org_created_idx").on(
      t.organizationId,
      t.createdAt
    ),
  ]
);

/** Conexión del negocio con su dataset de Meta (token cifrado en reposo). */
export const capiSettings = pgTable(
  "capi_settings",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    datasetId: text("dataset_id").notNull(),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /**
     * Qué etapa significa "lead calificado" PARA ESTE NEGOCIO. Las etapas
     * sembradas de WordPane CRM no incluyen ninguna con ese nombre y cada quien
     * renombra las suyas, así que se elige en vez de adivinarse. NULL = ese
     * evento no se emite. `set null` a propósito: borrar la etapa apaga el
     * evento, no rompe la configuración.
     */
    qualifiedStageId: text("qualified_stage_id").references(
      () => pipelineStage.id,
      { onDelete: "set null" }
    ),
    status: text("status", { enum: ["connected", "error"] })
      .notNull()
      .default("connected"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("capi_settings_org_uq").on(t.organizationId)]
);

/* ============================================================
 * Proveedor de IA (Ajustes → IA)
 * ============================================================ */

/**
 * Credencial del proveedor de IA de la organización (puerto de `ai_credentials`
 * de la edición en la nube, issue #85). Una fila por organización: proveedor (su
 * `base_url` OpenAI-compatible), modelo y token cifrado con los mismos helpers
 * que el de WhatsApp; hacia fuera solo `token_last4`.
 *
 * `status` lo escribe el adaptador según lo que respondió QUIEN COBRA: 401 →
 * `paused_invalid_token`, 402 → `paused_no_credit`. Un 429 o un 500 no pausan
 * (ver `server/ai/credentials.ts`). Guardar un token nuevo vuelve a `active`.
 *
 * Sin fila, el adaptador cae a las variables `OPENROUTER_*` del entorno
 * (respaldo para instalaciones automatizadas); con fila, la fila manda.
 */
export const aiCredentials = pgTable(
  "ai_credentials",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Preset de la UI; `base_url` es lo que de verdad identifica al proveedor. */
    provider: text("provider", { enum: ["openrouter", "openai_compatible"] })
      .notNull()
      .default("openrouter"),
    baseUrl: text("base_url").notNull(),
    model: text("model").notNull(),
    tokenCipher: text("token_cipher").notNull(),
    tokenIv: text("token_iv").notNull(),
    tokenTag: text("token_tag").notNull(),
    /** Lo ÚNICO del token que puede salir hacia el cliente. */
    tokenLast4: text("token_last4").notNull(),
    status: text("status", {
      enum: ["active", "paused_invalid_token", "paused_no_credit"],
    })
      .notNull()
      .default("active"),
    statusReason: text("status_reason"),
    statusChangedAt: timestamp("status_changed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("ai_credentials_org_uq").on(t.organizationId)]
);

/* ============================================================
 * 021 — Despacho al cerebro
 * ============================================================ */

/**
 * El outbox del despachador (spec 021): los turnos que el CRM le empuja a un
 * cerebro externo. El mensaje ya está en `message` antes de que exista una
 * fila aquí: bandeja primero, cerebro después.
 *
 * Misma tabla, columnas y estados que `dispatch` de la edición en la nube, sin lo que
 * allá es de la plataforma (`brain_generation`, `expires_at`, `brain_kind`,
 * `responded_message_id`).
 */
export const dispatch = pgTable(
  "dispatch",
  {
    /** Es el `dispatchId` que viaja al cerebro: la clave de idempotencia. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    status: text("status", {
      enum: [
        "pendiente",
        "en_vuelo",
        "entregado",
        "caducado_a_humano",
        "descartado",
      ],
    })
      .notNull()
      .default("pendiente"),
    /** Sube al tomar la fila: distingue a dos dueños de un mismo lease. */
    attempts: integer("attempts").notNull().default(0),
    /**
     * La ventana de agrupado: cada mensaje nuevo de la conversación la empuja
     * hacia adelante. El worker solo toma filas cuyo `not_before` ya venció,
     * así que una ráfaga se junta sola.
     */
    notBefore: timestamp("not_before").notNull().defaultNow(),
    firstMessageAt: timestamp("first_message_at").notNull(),
    lastMessageAt: timestamp("last_message_at").notNull(),
    leasedUntil: timestamp("leased_until"),
    /**
     * 025 — Los entrantes que este despacho le DEBE al cerebro: los que lo
     * encolaron o lo extendieron.
     *
     * La ráfaga se delimita por el último saliente, y eso confunde «sin
     * responder» con «sin entregar»: lo que el cliente escribe mientras el
     * cerebro piensa queda DETRÁS de su respuesta. Con los ids anotados, ese
     * mensaje viaja aunque ya haya una respuesta después de él. Nulo en filas
     * anteriores a esta columna, que se comportan como antes.
     */
    messageIds: jsonb("message_ids").$type<string[]>(),
    /**
     * 075 — Qué vuelta de la red de seguridad es este despacho: 0 si lo
     * provocó el cliente, 1 o 2 si lo volvió a mandar la red porque el
     * anterior quedó sin contestar. Viaja al cerebro como `relaunch`.
     */
    relaunchCount: integer("relaunch_count").notNull().default(0),
    /**
     * 075 — Cuándo la red de seguridad revisó este despacho entregado. Se
     * escribe UNA vez, con un UPDATE condicionado a que siga vacío: así dos
     * barridos (o dos procesos) no lo relanzan dos veces.
     */
    safetyNetAt: timestamp("safety_net_at"),
    /** Motivo del último fallo. Nunca el cuerpo firmado ni la llave. */
    lastError: text("last_error"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    /**
     * La pieza central de esta tabla: como máximo UN despacho vivo por
     * conversación. De aquí salen el agrupado de ráfagas y el orden, y
     * sobreviven a que alguien reescriba el worker, porque la garantía la da
     * Postgres y no la lógica.
     */
    uniqueIndex("dispatch_conversation_vivo_uq")
      .on(t.conversationId)
      .where(sql`${t.status} in ('pendiente', 'en_vuelo')`),
    /**
     * La tarjeta «Quién responde» pregunta por el último entregado y el último
     * fallido. Con `updated_at` en el índice esa pregunta cuesta lo mismo con
     * cien filas que con un millón; sin él, cada refresco ordenaba todo el
     * histórico. (En la edición en la nube es `dispatch_org_status_idx`, sin la tercera
     * columna: este es su superconjunto.)
     */
    index("dispatch_org_status_updated_idx").on(
      t.organizationId,
      t.status,
      t.updatedAt
    ),
    // La consulta del worker: pendientes cuya ventana ya venció.
    index("dispatch_status_notbefore_idx").on(t.status, t.notBefore),
    /**
     * 075 — La consulta de la red de seguridad: entregados que todavía no
     * revisó, por hora de entrega. Parcial: el histórico ya revisado no pesa.
     */
    index("dispatch_red_seguridad_idx")
      .on(t.updatedAt)
      .where(sql`${t.status} = 'entregado' and ${t.safetyNetAt} is null`),
  ]
);

/* ============================================================
 * 047 — Eventos de webhook guardados antes de procesarse
 * ============================================================ */

/**
 * El cuerpo de cada entrega de Meta o Zernio, tal como llegó, guardado ANTES
 * de acusar recibo. Si procesarlo falla, el barrido lo reintenta con espera
 * creciente (`src/server/webhooks/`); si no se pudo ni guardar, la ruta
 * responde 503 y reintenta quien lo mandó.
 *
 * Trae datos del cliente: se borra a los 7 días de procesado y a los 30 de
 * agotado, y nunca sale a la API ni a los logs.
 */
export const webhookEvent = pgTable(
  "webhook_event",
  {
    id: text("id").primaryKey(),
    /** Resuelto al recibir, con las mismas credenciales que usa la ingesta. */
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Quién lo procesa: el adaptador del canal y la fuente. */
    fuente: text("fuente", {
      enum: ["whatsapp", "meta_instagram", "meta_messenger", "zernio", "wame"],
    }).notNull(),
    payload: jsonb("payload").notNull(),
    /** SHA-256 del cuerpo crudo: la misma entrega dos veces es una fila. */
    huella: text("huella").notNull(),
    status: text("status", {
      enum: ["pendiente", "en_proceso", "procesado", "agotado"],
    })
      .notNull()
      .default("pendiente"),
    /** Sube al reclamar: distingue a dos dueños de una misma reserva. */
    attempts: integer("attempts").notNull().default(0),
    notBefore: timestamp("not_before").notNull().defaultNow(),
    leasedUntil: timestamp("leased_until"),
    /** El mensaje de la excepción, recortado. Nunca el cuerpo. */
    lastError: text("last_error"),
    processedAt: timestamp("processed_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("webhook_event_huella_uq").on(t.huella),
    // El barrido solo lee lo vivo: con el índice parcial, una tabla llena de
    // procesados no lo hace más lento.
    index("webhook_event_barrido_idx")
      .on(t.status, t.notBefore)
      .where(sql`${t.status} in ('pendiente', 'en_proceso')`),
    // Los conteos de Ajustes → WhatsApp.
    index("webhook_event_org_status_idx").on(t.organizationId, t.status),
  ]
);

/* ============================================================
 * 049 — Respuestas rápidas («/atajo» en el compositor)
 * ============================================================ */

/**
 * Textos que el equipo inserta con `/atajo` en vez de teclearlos otra vez
 * (horario, pago, envío…). Compartidas por la organización: las administra
 * quien configura y las usa cualquiera. No son plantillas de Meta: solo sirven
 * con la ventana abierta.
 */
export const quickReply = pgTable(
  "quick_reply",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Normalizado: minúsculas, sin acentos, `[a-z0-9_-]{1,32}`. */
    atajo: text("atajo").notNull(),
    /** Hasta 4 096 caracteres (el tope de WhatsApp). Admite `{nombre}`. */
    texto: text("texto").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("quick_reply_org_atajo_uq").on(t.organizationId, t.atajo)]
);

/* ============================================================
 * 050 — Notas internas en el hilo
 * ============================================================ */

/**
 * Lo que el equipo se anota dentro de una conversación y el cliente nunca ve.
 *
 * Tabla propia A PROPÓSITO, no un tipo de `message`: el envío a Meta, el
 * despacho al cerebro, «sin responder», la ventana y las métricas leen
 * `message`, y así ninguno puede tocar una nota por descuido. Una prueba
 * vigila que esas rutas no la mencionen.
 */
export const conversationNote = pgTable(
  "conversation_note",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    /** Si se borra la cuenta, la nota queda («Alguien del equipo»). */
    authorUserId: text("author_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    texto: text("texto").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("conversation_note_conv_idx").on(t.organizationId, t.conversationId, t.createdAt),
  ]
);

/**
 * 069 — Llaves de la API pública v1 (`/api/v1/*`), detrás de la bandera `API_V1`.
 *
 * Cada llave es de UNA organización: la organización de cada petición sale de
 * la llave, nunca del Host ni del cuerpo. Solo se guarda el sha256 de la llave
 * completa; el valor se enseña una sola vez, al crearla. Para reconocerla en
 * la lista quedan el prefijo visible y los últimos 4.
 *
 * La llave actúa con los permisos de quien la creó, recortados a sus
 * `scopes`: si esa persona pierde el acceso a la organización, la llave deja
 * de servir sin que nadie tenga que acordarse de revocarla.
 */
export const apiKey = pgTable(
  "api_key",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** `vk_` + los primeros caracteres: lo único que se reconoce a simple vista. */
    prefix: text("prefix").notNull(),
    last4: text("last4").notNull(),
    /** sha256 hex de la llave completa. */
    hash: text("hash").notNull(),
    /** `read` · `operate` · `send` · `configure` (mandar mensajes y configurar van aparte de operar). */
    scopes: text("scopes").array().notNull(),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at"),
    requestCount: integer("request_count").notNull().default(0),
    revokedAt: timestamp("revoked_at"),
    expiresAt: timestamp("expires_at"),
  },
  (t) => [
    uniqueIndex("api_key_hash_uq").on(t.hash),
    index("api_key_org_idx").on(t.organizationId),
  ]
);

/**
 * Fase 3 — OAuth para el MCP (claude.ai, ChatGPT, Claude Code sin llave).
 *
 * El servidor de autorización vive en el subdominio de CADA negocio: un
 * cliente registrado en `a.wordpanecrm.test` es de A y no sirve en B, y todo lo
 * que emite queda atado a esa organización. Es otra forma de presentarse ante
 * la misma puerta de `/api/v1`: el token actúa como la persona que lo
 * concedió, recortado a sus permisos, igual que una llave.
 */

/** Un cliente registrado por registro dinámico (RFC 7591). Siempre público: sin secreto, con PKCE. */
export const oauthClient = pgTable(
  "oauth_client",
  {
    /** El `client_id` que ve el cliente. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** `client_name` tal como lo mandó el cliente: no es de fiar, se enseña junto al host de regreso. */
    name: text("name").notNull(),
    redirectUris: text("redirect_uris").array().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("oauth_client_org_idx").on(t.organizationId)]
);

/**
 * Una app conectada: lo que una persona le concedió a un cliente. Es lo que
 * se ve (y se revoca) en Ajustes → API. Revocarla mata todos sus tokens.
 */
export const oauthGrant = pgTable(
  "oauth_grant",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** `read` · `operate` · `configure`. */
    scopes: text("scopes").array().notNull(),
    integrationPermissions: jsonb("integration_permissions").$type<IntegrationPermissions>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    lastUsedAt: timestamp("last_used_at"),
    requestCount: integer("request_count").notNull().default(0),
    revokedAt: timestamp("revoked_at"),
  },
  (t) => [
    index("oauth_grant_org_idx").on(t.organizationId),
    index("oauth_grant_client_user_idx").on(t.clientId, t.userId),
  ]
);

/**
 * Códigos de autorización, tokens de acceso y de refresco. Como las llaves,
 * solo se guarda el sha256: el valor sale una vez, en la respuesta.
 */
export const oauthToken = pgTable(
  "oauth_token",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    grantId: text("grant_id")
      .notNull()
      .references(() => oauthGrant.id, { onDelete: "cascade" }),
    /** `code` · `access` · `refresh`. */
    kind: text("kind").notNull(),
    hash: text("hash").notNull(),
    scopes: text("scopes").array().notNull(),
    /** Solo en `code`: PKCE (S256) y el redirect_uri exacto que se usó. */
    codeChallenge: text("code_challenge"),
    redirectUri: text("redirect_uri"),
    expiresAt: timestamp("expires_at").notNull(),
    /** Un código o un refresh se usan UNA vez; reusarlos delata un robo. */
    usedAt: timestamp("used_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("oauth_token_hash_uq").on(t.hash),
    index("oauth_token_grant_idx").on(t.grantId),
  ]
);

/**
 * 070 — Chats fijados arriba de la Bandeja, de CADA usuario: lo que fija una
 * persona del equipo no cambia la Bandeja de las demás. Máximo 3 por usuario
 * (lo impone `src/server/inbox/pins.ts`). Se borra con la conversación y con
 * el usuario.
 */
export const conversationPin = pgTable(
  "conversation_pin",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    pinnedAt: timestamp("pinned_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("conversation_pin_user_conv_uq").on(t.userId, t.conversationId),
    index("conversation_pin_org_user_idx").on(t.organizationId, t.userId),
  ]
);

/**
 * 072 — Reacciones a un mensaje (👍 ❤️ …), del cliente o del equipo.
 *
 * Una por actor y mensaje: WhatsApp, Instagram y Messenger guardan UNA sola
 * reacción del negocio por mensaje, así que el equipo es un solo actor
 * (`user_id` dice quién la puso). Quitar la reacción borra la fila.
 */
export const messageReaction = pgTable(
  "message_reaction",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversation.id, { onDelete: "cascade" }),
    messageId: text("message_id")
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
    actor: text("actor", { enum: ["cliente", "equipo"] }).notNull(),
    /** Quién del equipo la puso; null en las del cliente. */
    userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("message_reaction_message_actor_uq").on(t.messageId, t.actor),
    index("message_reaction_conv_idx").on(t.organizationId, t.conversationId),
  ]
);

export const uazapiCredentials = pgTable("uazapi_credentials", {
  platformConnectionId: uuid("platform_connection_id"),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  accountKey: text("account_key").notNull().default("principal"),
  active: boolean("active").notNull().default(true),
  baseUrl: text("base_url").notNull(),
  instanceId: text("instance_id").notNull(),
  instanceName: text("instance_name").notNull(),
  syncPolicy: jsonb("sync_policy").$type<import("@/lib/uaz-sync").SyncPolicy>(),
  syncSince: timestamp("sync_since"),
  groupsEnabled: boolean("groups_enabled").notNull().default(false),
  tokenCipher: text("token_cipher").notNull(),
  tokenIv: text("token_iv").notNull(),
  tokenTag: text("token_tag").notNull(),
  connected: boolean("connected").notNull().default(false),
}, (table) => [primaryKey({ columns: [table.organizationId, table.accountKey] }), uniqueIndex("uazapi_instance_idx").on(table.baseUrl, table.instanceId).where(sql`${table.active}`), uniqueIndex("uazapi_org_instance_idx").on(table.organizationId, table.baseUrl, table.instanceId)]);

// Contas habilitadas explicitamente para a caixa de mensagens unificada do Zernio.
export const zernioInboxAccount = pgTable("zernio_inbox_account", {
  connectedAt: timestamp("connected_at").notNull().defaultNow(),
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  platform: text("platform").notNull(),
  displayName: text("display_name").notNull(),
  tokenCipher: text("token_cipher").notNull(),
  tokenIv: text("token_iv").notNull(),
  tokenTag: text("token_tag").notNull(),
}, (table) => [uniqueIndex("zernio_inbox_account_org_ref").on(table.organizationId, table.accountId)]);

const asaasTenant = () => text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" });
export const asaasConnection = pgTable("asaas_connection", {
  id: text("id").primaryKey(), organizationId: asaasTenant(),
  environment: text("environment").$type<AsaasEnvironment>().notNull(),
  active: boolean("active").notNull().default(true),
  apiKey: jsonb("api_key").$type<AsaasEncryptedValue>().notNull(),
  webhookToken: jsonb("webhook_token").$type<AsaasEncryptedValue>().notNull(),
}, (t) => [
  uniqueIndex("asaas_connection_org_environment_uq").on(t.organizationId, t.environment),
  uniqueIndex("asaas_connection_active").on(t.organizationId).where(sql`${t.active}`),
]);

export const asaasCustomer = pgTable("asaas_customer", {
  id: text("id").primaryKey(), organizationId: asaasTenant(),
  providerId: text("provider_id"),
});

export const asaasCharge = pgTable("asaas_charge", {
  id: text("id").primaryKey(), organizationId: asaasTenant(), leadId: text("lead_id").notNull(),
  conversationId: text("conversation_id").notNull(),
  environment: text("environment").$type<AsaasEnvironment>().notNull(),
  creatorUserId: text("creator_user_id").references(() => user.id, { onDelete: "set null" }),
  agentIssued:boolean("agent_issued").notNull().default(false),
  fingerprint: text("fingerprint").notNull(), payerKey: text("payer_key").notNull(), amountCents: integer("amount_cents").notNull(),
  description: text("description").notNull(), dueDate: text("due_date").notNull(),
  billingType: text("billing_type").$type<AsaasBillingMethod>().notNull(),
  payer: jsonb("payer").$type<AsaasEncryptedValue>(), customerId: text("customer_id"),
  createState: text("create_state").$type<"draft"|"requested"|"ready"|"rejected">().notNull().default("draft"),
  providerId: text("provider_id"), invoiceUrl: text("invoice_url"), paymentStatus: text("payment_status"),
  delivery: text("delivery").$type<"pending"|"sending"|"sent"|"uncertain"|"held">().notNull().default("pending"),
  messageId: text("message_id"), createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("asaas_charge_reminder_date").on(t.organizationId,t.dueDate).where(sql`${t.delivery}='sent' and ${t.environment}='production'`),
  check("asaas_charge_amount_check", sql`${t.amountCents} > 0`),
  uniqueIndex("asaas_charge_offer_uq").on(t.organizationId, t.leadId, t.environment, t.fingerprint),
  uniqueIndex("asaas_charge_provider_uq").on(t.organizationId, t.environment, t.providerId),
]);
export type AsaasCharge = typeof asaasCharge.$inferSelect;

export const uazapiReceipt = pgTable("uazapi_receipt", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  messageId: text("message_id").notNull(),
  rank: integer("rank").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, table => [primaryKey({columns:[table.organizationId,table.messageId]})]);

export const uazapiTemplate = pgTable("uazapi_template", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  content: jsonb("content").$type<import("@/lib/uazapi-interactive").UazInteractive>().notNull(),
}, t => [uniqueIndex("uazapi_template_org_name").on(t.organizationId, t.name)]);

export const dismissedEmailThread = pgTable("dismissed_email_thread", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  threadKey: text("thread_key").notNull(),
  dismissedAt: timestamp("dismissed_at").notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.organizationId, t.threadKey] })]);

export const scheduledChat = pgTable("scheduled_chat", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  conversationId: text("conversation_id").references(() => conversation.id, {onDelete:"cascade"}),
  creatorUserId: text("creator_user_id").references(() => user.id, { onDelete: "set null" }),
  expectedPhone: text("expected_phone"), expectedUazInstance: text("expected_uaz_instance"), expectedMetaPhoneNumberId: text("expected_meta_phone_number_id"),
  mailbox: text("mailbox"), thread: text("thread"), parent: text("parent"),
  recipient: text("recipient").notNull(), channel: text("channel").notNull(),
  body: text("body").notNull(), due: timestamp("due").notNull(),
  audioDigest: text("audio_digest"),
  interactive: jsonb("interactive").$type<UazInteractive>(),
  status: text("status").notNull().default("pending"), claimed: timestamp("claimed"), detail: text("detail"),
}, t => [
  index("scheduled_chat_due").on(t.status, t.due),
  check("scheduled_chat_interactive_channel_check", sql`${t.interactive} is null or (
    ${t.channel} = 'whatsapp' and ${t.conversationId} is not null and ${t.audioDigest} is null
    and ${t.expectedUazInstance} is not null and ${t.expectedPhone} is not null
  )`),
]);

export const scheduledChatAudio = pgTable("scheduled_chat_audio", {
  jobId: text("job_id").primaryKey().references(() => scheduledChat.id, { onDelete: "cascade" }),
  data: customType<{ data: Buffer }>({ dataType: () => "bytea" })("data").notNull(),
  mimeType: text("mime_type").notNull(),
  fileName: text("file_name").notNull(),
  voice: boolean("voice").notNull(),
}, t => [check("scheduled_chat_audio_data_check", sql`octet_length(${t.data}) between 1 and 16777216`)]);

export const archivedEmail = pgTable("archived_email", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  mailbox: text("mailbox").notNull().references(() => zernioInboxAccount.id, {onDelete:"cascade"}),
  threadId: text("thread_id").notNull(),
  receivedAt: timestamp("received_at").notNull(),
  snapshot: jsonb("snapshot").notNull().$type<Omit<import("@/lib/zernio-inbox").ZernioThread,"proof">>(),
}, t => [primaryKey({columns:[t.mailbox,t.threadId]})]);

export const emailAssignment = pgTable("email_assignment", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  mailbox: text("mailbox").notNull().references(() => zernioInboxAccount.id, {onDelete:"cascade"}),
  threadId: text("thread_id").notNull(),
  assigneeId: text("assignee_id").notNull().references(() => member.id, {onDelete:"cascade"}),
}, t => [primaryKey({columns:[t.mailbox,t.threadId]})]);

export const reminderRule = pgTable("billing_reminder_rule", {
  organizationId:asaasTenant().primaryKey(),
  settings:jsonb("settings").notNull().$type<import("@/lib/billing-reminders").ReminderSettings>(),
});
export const reminderLog = pgTable("billing_reminder_log", {
  chargeId:text("charge_id").notNull().references(()=>asaasCharge.id,{onDelete:"cascade"}),
  phase:text("phase").notNull(), status:text("status").notNull(),
  createdAt:timestamp("created_at").notNull().defaultNow(),
}, t=>[primaryKey({columns:[t.chargeId,t.phase]})]);

export const billingProfile = pgTable("billing_profile", {
  contactId: text("contact_id").primaryKey().references(() => contact.id, { onDelete: "cascade" }),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  details: jsonb("details").$type<AsaasEncryptedValue>(),
  linkHash: text("link_hash"),
  expiresAt: timestamp("expires_at"),
});
export const agentBillingOffer = pgTable("agent_billing_offer", {
  leadId: text("lead_id").primaryKey().references(() => lead.id, {onDelete:"cascade"}),
  organizationId: text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
  terms: jsonb("terms").notNull().$type<import("@/server/asaas/types").OfferTerms>(),
});

export const clientfenceConnection=pgTable("clientfence_connection",{
 helpdeskId:integer("helpdesk_id"),
 resolutionDelayMinutes:integer("resolution_delay_minutes"),
 autoTicketDelayMinutes:integer("auto_ticket_delay_minutes"),
 autoTicketSince:timestamp("auto_ticket_since"),
 saleProducts:jsonb("sale_products").$type<number[]>().notNull().default([]),
 agentTools:jsonb("agent_tools").$type<string[]>().notNull().default([]),
 organizationId:text("organization_id").primaryKey().references(()=>organization.id,{onDelete:"cascade"}),
 baseUrl:text("base_url").notNull(),apiKey:jsonb("api_key").$type<AsaasEncryptedValue>().notNull(),
 enabled:boolean("enabled").notNull().default(false),documentField:text("document_field").notNull().default(""),revision:text("revision").notNull()
});
export const clientfenceLink=pgTable("clientfence_link",{
 contactId:text("contact_id").primaryKey().references(()=>contact.id,{onDelete:"cascade"}),
 organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
 baseUrl:text("base_url").notNull(),clientId:integer("client_id").notNull()
});

export const financeImport = pgTable("finance_import", {
  id: uuid("id").primaryKey(),
  organizationId: asaasTenant(),
  environment: text("environment").$type<AsaasEnvironment>().notNull(),
  actorId: text("actor_id").references(() => user.id, {onDelete:"set null"}),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  created: integer("created").notNull(),
  existing: integer("existing").notNull(),
  failed: integer("failed").notNull(),
}, t => [index("finance_import_history").on(t.organizationId, t.environment, t.createdAt)]);

export const financeSelection = pgTable("finance_selection", {
  organizationId: asaasTenant(),
  environment: text("environment").$type<AsaasEnvironment>().notNull(),
  providerId: text("provider_id").notNull(),
  title: text("title").notNull(),
  contactId: text("contact_id").references(() => contact.id, {onDelete:"set null"}),
  customerId: text("customer_id"),
  batchId: uuid("batch_id").references(() => financeImport.id, {onDelete:"set null"}),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
}, table => [primaryKey({columns:[table.organizationId, table.environment, table.providerId]})]);

export const contactRegistrationLink = pgTable("contact_registration_link", {
  organizationId: asaasTenant(),
  contactId: text("contact_id").notNull().references(() => contact.id, {onDelete:"cascade"}),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at",{withTimezone:true}).notNull(),
}, table => [primaryKey({columns:[table.organizationId,table.contactId]})]);

export const audioNoteCredential = pgTable("audio_note_credential", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  tokenCipher: text("token_cipher").notNull(),
  tokenIv: text("token_iv").notNull(),
  tokenTag: text("token_tag").notNull(),
  tokenLast4: text("token_last4").notNull(),
}, table => [primaryKey({ columns: [table.organizationId, table.provider] })]);

export const audioNoteSettings = pgTable("audio_note_settings", {
  organizationId: text("organization_id").primaryKey().references(()=>organization.id,{onDelete:"cascade"}),
  transcript:boolean("transcript").notNull(), summary:boolean("summary").notNull(),
  speechProvider: text("speech_provider").notNull().default("openrouter"),
  summaryProvider: text("summary_provider").notNull().default("openrouter"),
  speechModel:text("speech_model").notNull(), summaryModel:text("summary_model").notNull(),
});
export const audioNote = pgTable("audio_note", {
  messageId:text("message_id").primaryKey().references(()=>message.id,{onDelete:"cascade"}),
  organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
  conversationId:text("conversation_id").notNull().references(()=>conversation.id,{onDelete:"cascade"}),
  showTranscript:boolean("show_transcript").notNull(),showSummary:boolean("show_summary").notNull(),
  speechProvider: text("speech_provider").notNull().default("openrouter"),
  summaryProvider: text("summary_provider").notNull().default("openrouter"),
  speechModel:text("speech_model").notNull(),summaryModel:text("summary_model").notNull(),
  transcript:text("transcript"),summary:text("summary"),state:text("state").notNull().default("pending"),
  attempts:integer("attempts").notNull().default(0),retryAt:timestamp("retry_at",{withTimezone:true}).notNull().defaultNow(),
  lease:text("lease"),error:text("error"),
},table=>[index("audio_note_due").on(table.retryAt).where(sql`${table.state}='pending'`),index("audio_note_thread").on(table.organizationId,table.conversationId)]);

export const crmMailbox = pgTable("crm_mailbox", {
  id: text("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  email: text("email").notNull(), name: text("name").notNull(),
  credentials: jsonb("credentials").notNull().$type<AsaasEncryptedValue>(),
  signature: text("signature").notNull().default(""), historyDays: integer("history_days").notNull(),
  active: boolean("active").notNull().default(true), nextSync: timestamp("next_sync",{withTimezone:true}).notNull().defaultNow(),
  syncLease: text("sync_lease"), syncedAt: timestamp("synced_at",{withTimezone:true}), syncError: text("sync_error"),
  cursors: jsonb("cursors").notNull().default({}),
}, t => [uniqueIndex("crm_mailbox_organization_id_email_key").on(t.organizationId,t.email)]);

export const crmMailboxMember = pgTable("crm_mailbox_member", {
  mailboxId: text("mailbox_id").notNull().references(() => crmMailbox.id,{onDelete:"cascade"}),
  memberId: text("member_id").notNull().references(() => member.id,{onDelete:"cascade"}),
  canSend: boolean("can_send").notNull().default(false),
}, t => [primaryKey({columns:[t.mailboxId,t.memberId]})]);

export const crmMailThread = pgTable("crm_mail_thread", {
  id: text("id").primaryKey(), mailboxId: text("mailbox_id").notNull().references(() => crmMailbox.id,{onDelete:"cascade"}),
  subject: text("subject").notNull(), updatedAt: timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
  unread: boolean("unread").notNull().default(true), archived: boolean("archived").notNull().default(false),
  assigneeId: text("assignee_id").references(() => member.id,{onDelete:"set null"}),
  contactId: text("contact_id").references(() => contact.id,{onDelete:"set null"}),
  leadId: text("lead_id").references(() => lead.id,{onDelete:"set null"}),
  prospectId: uuid("prospect_id"),
}, t => [index("crm_mail_thread_queue").on(t.mailboxId,t.archived,t.updatedAt.desc(),t.id)]);

export const crmMailMessage = pgTable("crm_mail_message", {
  id: text("id").primaryKey(), threadId: text("thread_id").notNull().references(() => crmMailThread.id,{onDelete:"cascade"}),
  mailboxId: text("mailbox_id").notNull().references(() => crmMailbox.id,{onDelete:"cascade"}),
  internetId: text("internet_id"), sender: text("sender").notNull(), subject: text("subject").notNull(), body: text("body").notNull(),
  unread: boolean("unread").notNull().default(false),
  htmlBody: text("html_body"), trashedAt: timestamp("trashed_at",{withTimezone:true}),
  recipients: jsonb("recipients").notNull(), attachments: jsonb("attachments").notNull().default([]),
  refs: text("refs").array().notNull().default([]),
  createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow(), outgoing: boolean("outgoing").notNull().default(false),
  state: text("state").notNull().default("received"), dueAt: timestamp("due_at",{withTimezone:true}),
  claimedAt: timestamp("claimed_at",{withTimezone:true}), creatorId: text("creator_id").references(() => user.id,{onDelete:"set null"}),
  error: text("error"),
}, t => [
  uniqueIndex("crm_mail_message_mailbox_id_internet_id_key").on(t.mailboxId,t.internetId),
  index("crm_mail_message_thread").on(t.threadId,t.createdAt),
  index("crm_mail_message_unread").on(t.threadId).where(sql`${t.unread} and ${t.trashedAt} is null`),
  index("crm_mail_message_due").on(t.dueAt).where(sql`${t.state} in ('queued','sending')`),
  check("crm_mail_message_state_check",sql`${t.state} in ('received','draft','queued','sending','sent','failed','uncertain','cancelled')`),
]);

export const crmMailNote = pgTable("crm_mail_note", {
  id:text("id").primaryKey(), threadId:text("thread_id").notNull().references(()=>crmMailThread.id,{onDelete:"cascade"}),
  authorId:text("author_id").references(()=>user.id,{onDelete:"set null"}),body:text("body").notNull(),
  createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
});

export const crmMailBooking = pgTable("crm_mail_booking", {
  threadId:text("thread_id").notNull().references(()=>crmMailThread.id,{onDelete:"cascade"}),
  bookingId:text("booking_id").notNull().references(()=>booking.id,{onDelete:"cascade"}),
},t=>[primaryKey({columns:[t.threadId,t.bookingId]})]);

export const crmConnectionAccess = pgTable("crm_connection_access", {
  organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
  connectionKey:text("connection_key").notNull(),
},t=>[primaryKey({columns:[t.organizationId,t.connectionKey]})]);

export const crmConnectionUser = pgTable("crm_connection_user", {
  organizationId:text("organization_id").notNull(),
  connectionKey:text("connection_key").notNull(),
  memberId:text("member_id").notNull().references(()=>member.id,{onDelete:"cascade"}),
},t=>[
  primaryKey({columns:[t.organizationId,t.connectionKey,t.memberId]}),
  foreignKey({columns:[t.organizationId,t.connectionKey],foreignColumns:[crmConnectionAccess.organizationId,crmConnectionAccess.connectionKey]}).onDelete("cascade"),
]);

export const supportFeedbackSettings = pgTable("support_feedback_settings", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  config: jsonb("config").$type<import("@/lib/support-feedback").FeedbackSettings>().notNull(),
});

export const supportFeedback = pgTable("support_feedback", {
  id: uuid("id").primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  conversationId: text("conversation_id").notNull().references(() => conversation.id, { onDelete: "cascade" }),
  operatorId: text("operator_id").references(() => member.id, { onDelete: "set null" }),
  operatorName: text("operator_name"),
  requestedBy: text("requested_by").references(() => user.id, { onDelete: "set null" }),
  connectionKey: text("connection_key").notNull(),
  kind: text("kind", { enum: ["human","ai","mixed"] }).notNull(),
  state: text("state", { enum: ["pending","sending","sent","failed","uncertain","cancelled"] }).notNull().default("pending"),
  closedAt: timestamp("closed_at", { withTimezone: true }).notNull(),
  sendAt: timestamp("send_at", { withTimezone: true }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  score: integer("score"),
  comment: text("comment"),
  ratedAt: timestamp("rated_at", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by").references(() => user.id, { onDelete: "set null" }),
  resolution: text("resolution"),
  error: text("error"),
}, t => [
  unique("support_feedback_conversation_id_closed_at_key").on(t.conversationId,t.closedAt),
  index("support_feedback_queue").on(t.sendAt).where(sql`${t.state} = 'pending'`),
  index("support_feedback_org_period").on(t.organizationId,t.closedAt),
  index("support_feedback_conversation").on(t.conversationId,t.closedAt.desc()),
  check("support_feedback_kind_check",sql`${t.kind} in ('human','ai','mixed')`),
  check("support_feedback_state_check",sql`${t.state} in ('pending','sending','sent','failed','uncertain','cancelled')`),
  check("support_feedback_score_check",sql`${t.score} between 1 and 5`),
  check("support_feedback_comment_check",sql`char_length(${t.comment}) <= 1000`),
  check("support_feedback_resolution_check",sql`char_length(${t.resolution}) <= 1000`),
]);

// 152 — Memória aprovada pela equipe e compartilhada só com agentes autorizados.
export const agentContactMemory = pgTable("agent_contact_memory", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  contactId: text("contact_id").notNull().references(() => contact.id, { onDelete: "cascade" }),
  version: uuid("version").notNull(),
  content: jsonb("content").$type<AsaasEncryptedValue>(),
  approvedBy: text("approved_by").references(() => user.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.organizationId, t.contactId] })]);

// 153 — Espera persistente, única por turno. O vencimento apenas libera a revisão.
export const agentWait = pgTable("agent_wait", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  turnId: text("turn_id").notNull(),
  conversationId: text("conversation_id").notNull().references(() => conversation.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
  followup: text("followup").notNull(),
  state: text("state", {enum:["waiting","review","cancelled","done"]}).notNull().default("waiting"),
  reason: text("reason").notNull().default("Aguardando o prazo"),
  actor: text("actor").references(() => user.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.organizationId, t.turnId] }),
  index("agent_wait_queue").on(t.checkedAt,t.dueAt).where(sql`${t.state} in ('waiting','review')`),
  index("agent_wait_org").on(t.organizationId,t.state,t.dueAt),
]);

// 154–155 — Laboratório e fila de aprendizado.
export const agentLabRun = pgTable("agent_lab_run", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  id: uuid("id").notNull().defaultRandom(),
  revision: integer("revision").notNull(),
  draft: boolean("draft").notNull(),
  actor: text("actor").references(() => user.id, { onDelete: "set null" }),
  content: jsonb("content").notNull().$type<AsaasEncryptedValue>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.organizationId, t.id] }),
  index("agent_lab_run_recent").on(t.organizationId, t.createdAt.desc(), t.id.desc()),
  check("agent_lab_run_revision_check", sql`${t.revision} >= 0`),
]);

export const agentLearning = pgTable("agent_learning", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  turnId: text("turn_id").notNull(),
  agent: text("agent").notNull(),
  revision: integer("revision").notNull(),
  source: text("source").notNull(),
  fingerprint: text("fingerprint").notNull(),
  content: jsonb("content").notNull().$type<AsaasEncryptedValue>(),
  author: text("author").references(() => user.id, { onDelete: "set null" }),
  state: text("state").notNull().default("pending"),
  trail: jsonb("trail").notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.organizationId, t.turnId] }),
  index("agent_learning_queue").on(t.organizationId,t.state,t.agent,t.fingerprint,t.createdAt.desc()),
  check("agent_learning_source_check", sql`${t.source} in ('correction','question')`),
  check("agent_learning_state_check", sql`${t.state} in ('pending','approved','rejected','reverted')`),
]);

export const agentLearningRun = pgTable("agent_learning_run", {
  id: uuid("id").primaryKey(),
  organizationId: text("organization_id").notNull(),
  turnId: text("turn_id").notNull(),
  revision: integer("revision").notNull(),
  fingerprint: text("fingerprint").notNull(),
  passed: boolean("passed").notNull(),
  content: jsonb("content").notNull().$type<AsaasEncryptedValue>(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  foreignKey({ columns: [t.organizationId, t.turnId], foreignColumns: [agentLearning.organizationId, agentLearning.turnId] }).onDelete("cascade"),
  index("agent_learning_run_latest").on(t.organizationId,t.turnId,t.createdAt.desc(),t.id.desc()),
]);

export const supervisorConfig = pgTable("supervisor_config", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  config: jsonb("config").notNull().$type<import("@/lib/supervisor-config").SupervisorConfig>(),
  usageDay: text("usage_day").notNull().default(""),
  used: integer("used").notNull().default(0),
  spent: integer("spent").notNull().default(0),
  availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
});

export const supervisorQueue = pgTable("supervisor_queue", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  turnId: text("turn_id").notNull(),
  attempts: integer("attempts").notNull().default(0),
  state: text("state").notNull().default("waiting"),
  readyAt: timestamp("ready_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  primaryKey({ columns: [t.organizationId, t.turnId] }),
  index("supervisor_queue_due").on(t.organizationId,t.state,t.readyAt),
]);

export const agentIncident = pgTable("agent_incident", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  turnId: text("turn_id").notNull(),
  conversationId: text("conversation_id").notNull().references(() => conversation.id, {onDelete:"cascade"}),
  agent: text("agent").notNull(),
  channel: text("channel").notNull(),
  risk: text("risk").notNull(),
  state: text("state").notNull(),
  responsible: text("responsible").references(() => user.id, {onDelete:"set null"}),
  automatic: boolean("automatic").notNull(),
  paused: boolean("paused").notNull().default(false),
  content: jsonb("content").notNull().$type<AsaasEncryptedValue>(),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
  alertedAt: timestamp("alerted_at", {withTimezone:true}),
  seenBy: text("seen_by").array().notNull().default([]),
  resolvedAt: timestamp("resolved_at", {withTimezone:true}),
  reviewer: text("reviewer").references(() => user.id, {onDelete:"set null"}),
  resolution: jsonb("resolution").$type<AsaasEncryptedValue>(),
}, t => [
  primaryKey({ columns: [t.organizationId,t.turnId] }),
  index("agent_incident_pause").on(t.organizationId,t.conversationId).where(sql`paused and resolved_at is null`),
  index("agent_incident_recent").on(t.organizationId,t.createdAt.desc()),
  check("agent_incident_risk_check", sql`${t.risk} in ('alto','médio','baixo')`),
]);

export const agentSalesReview = pgTable("agent_sales_review", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  leadId: text("lead_id").notNull().references(() => lead.id, {onDelete:"cascade"}),
  conversationId: text("conversation_id").notNull().references(() => conversation.id, {onDelete:"cascade"}),
  slot: text("slot").notNull(),
  messageId: text("message_id").references(() => message.id, {onDelete:"cascade"}),
  value: text("value").notNull(),
  decision: text("decision").notNull(),
  content: jsonb("content").notNull().$type<AsaasEncryptedValue>(),
  reviewer: text("reviewer").references(() => user.id, {onDelete:"set null"}),
  revision: integer("revision").notNull().default(1),
  updatedAt: timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
}, t => [
  primaryKey({columns:[t.organizationId,t.leadId,t.conversationId,t.slot]}),
  check("agent_sales_review_decision_check",sql`${t.decision} in ('manual','accepted','rejected','draft')`),
]);

export const agentComplement = pgTable("agent_complement", {
 organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
 baseId:uuid("base_id").notNull(),extraId:uuid("extra_id").notNull(),reason:text("reason").notNull()
},t=>[primaryKey({columns:[t.organizationId,t.baseId,t.extraId]}),check("agent_complement_check",sql`${t.baseId}<>${t.extraId}`)]);
export const agentDeclinedExtra=pgTable("agent_declined_extra",{
 organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
 conversationId:text("conversation_id").notNull().references(()=>conversation.id,{onDelete:"cascade"}),
 extraId:uuid("extra_id").notNull()
},t=>[primaryKey({columns:[t.organizationId,t.conversationId,t.extraId]})]);
export const agentOfferReview=pgTable("agent_offer_review",{
 organizationId:text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
 conversationId:text("conversation_id").notNull().references(()=>conversation.id,{onDelete:"cascade"}),
 id:uuid("id").notNull(),fingerprint:text("fingerprint").notNull(),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
 approvedBy:text("approved_by").references(()=>user.id,{onDelete:"set null"}),
 proposalId:uuid("proposal_id")
},t=>[primaryKey({columns:[t.organizationId,t.conversationId,t.id]})]);

export const agentKnowledge = pgTable("agent_knowledge", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  id: uuid("id").notNull().defaultRandom(),
  revision: integer("revision").notNull().default(1),
  version: integer("version").notNull().default(1),
  scope: text("scope").notNull(),
  target: text("target").notNull().default(""),
  active: boolean("active").notNull().default(true),
  frequency: integer("frequency").notNull().default(0),
  nextCheck: timestamp("next_check",{withTimezone:true}),
  content: jsonb("content").notNull().$type<AsaasEncryptedValue>(),
}, t => [
  primaryKey({ columns:[t.organizationId,t.id] }),
  index("agent_knowledge_schedule").on(t.nextCheck).where(sql`active and frequency>0`),
  check("agent_knowledge_scope_check",sql`${t.scope} in ('company','department','agent')`),
  check("agent_knowledge_frequency_check",sql`${t.frequency} in (0,1,7,30)`),
]);

export const agentUsage = pgTable("agent_usage", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  id: text("id").notNull(),
  agent: text("agent").notNull(),
  channel: text("channel").notNull(),
  kind: text("kind").notNull(),
  provider: text("provider").notNull(),
  model: text("model").notNull(),
  estimate: numeric("estimate").notNull(),
  cost: numeric("cost"),
  reconciledBy: text("reconciled_by"),
  reconciledAt: timestamp("reconciled_at",{withTimezone:true}),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  state: text("state").notNull().default("reserved"),
  createdAt: timestamp("created_at", {withTimezone:true}).notNull().defaultNow(),
}, t => [
  primaryKey({columns:[t.organizationId,t.id]}),
  index("agent_usage_recent").on(t.organizationId,t.createdAt.desc()),
  index("agent_usage_turn").on(t.organizationId,sql`substring(${t.id} from '^turn:(.+):[^:]+$')`).where(sql`${t.id} like 'turn:%'`),
  check("agent_usage_state_check",sql`${t.state} in ('reserved','done','failed')`),
  check("agent_usage_estimate_check",sql`${t.estimate} >= 0`),
  check("agent_usage_cost_check",sql`${t.cost} >= 0`),
  check("agent_usage_input_tokens_check",sql`${t.inputTokens} >= 0`),
  check("agent_usage_output_tokens_check",sql`${t.outputTokens} >= 0`),
]);

export const agentFinance = pgTable("agent_finance", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id, {onDelete:"cascade"}),
  revision: integer("revision").notNull().default(1),
  settings: jsonb("settings").notNull(),
  nextCheck: timestamp("next_check",{withTimezone:true}).notNull().defaultNow(),
});
export const agentFinanceNotice = pgTable("agent_finance_notice", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  id: uuid("id").notNull().defaultRandom(),
  period: text("period").notNull(),
  scope: text("scope").notNull(),
  label: text("label").notNull(),
  threshold: integer("threshold").notNull(),
  createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
  seenBy: text("seen_by").array().notNull().default(sql`'{}'`),
},t=>[primaryKey({columns:[t.organizationId,t.id]}), unique().on(t.organizationId,t.period,t.scope,t.threshold)]);

export const callConnector = pgTable("crm_call_connector", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  id: uuid("id").primaryKey().defaultRandom(),
  agentId: text("agent_id").notNull(),
  name: text("name").notNull(),
  secret: jsonb("secret").$type<AsaasEncryptedValue>(),
  enabled: boolean("enabled").notNull().default(false),
}, t => [
  unique().on(t.organizationId,t.agentId),
  check("crm_call_connector_check", sql`not ${t.enabled} or ${t.secret} is not null`),
]);

export const agentCall = pgTable("crm_agent_call", {
  organizationId: text("organization_id").notNull().references(() => organization.id, {onDelete:"cascade"}),
  remoteId: text("remote_id").notNull(),
  conversationId: text("conversation_id").references(() => conversation.id, {onDelete:"cascade"}),
  startedAt: timestamp("started_at", {withTimezone:true}).notNull(),
  content: jsonb("content").$type<AsaasEncryptedValue>().notNull(),
}, t => [
  primaryKey({columns:[t.organizationId,t.remoteId]}),
  index("crm_agent_call_history").on(t.organizationId,t.conversationId,t.startedAt.desc(),t.remoteId),
]);

export const voicePilot = pgTable("crm_voice_pilot", {
  organizationId: text("organization_id").notNull().references(()=>organization.id,{onDelete:"cascade"}),
  id: uuid("id").primaryKey(),
  connectorId: uuid("connector_id").notNull().references(()=>callConnector.id,{onDelete:"cascade"}),
  specialistId: text("specialist_id"),
  specialistRevision: integer("specialist_revision"),
  actor: text("actor").notNull(),
  state: text("state").notNull(),
  remoteId: text("remote_id"),
  createdAt: timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),
}, t=>[index("crm_voice_pilot_recent").on(t.connectorId,t.createdAt.desc())]);

export const prospectCadenceRefusal = pgTable("prospect_cadence_refusal", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(),
  destination: text("destination").notNull(),
  refusedAt: timestamp("refused_at", { withTimezone: true }).notNull().default(sql`clock_timestamp()`),
  actor: text("actor"),
  source: text("source").notNull(),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  releasedBy: text("released_by"),
  evidence: text("evidence"),
}, t => [
  index("cadence_refusal_lookup").on(t.organizationId, t.channel, t.destination, t.refusedAt.desc()),
  check("prospect_cadence_refusal_channel_check", sql`${t.channel} in ('whatsapp','email','call')`),
]);

export const onboardingProgress = pgTable("onboarding_progress", {
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  profile: text("profile").notNull().default(""),
  status: text("status").notNull().default("new"),
  completed: text("completed").array().notNull().default(sql`'{}'::text[]`),
  visited: text("visited").array().notNull().default(sql`'{}'::text[]`),
  total: integer("total").notNull().default(0),
  lastStep: text("last_step"),
  startedAt: timestamp("started_at"),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  completedAt: timestamp("completed_at"),
}, t => [primaryKey({columns:[t.organizationId,t.userId]})]);

export { intelligenceGoal } from "./goal-schema";
export * from "./academy-schema";

// One explicit owner consent per managed CRM. Only digests of temporary codes.
export const platformAccess = pgTable("platform_access", {
  org: text("org").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  owner: text("owner").notNull().references(() => user.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  subject: text("subject"),
  pairing: text("pairing"),
  pairingUntil: timestamp("pairing_until"),
  ticket: text("ticket"),
  ticketUntil: timestamp("ticket_until"),
  origin: text("origin"),
  linkedAt: timestamp("linked_at"),
});

export const platformSupportDestination = pgTable("platform_support_destination", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  installationId: uuid("installation_id").notNull(),
  origin: text("origin").notNull(),
  grantId: uuid("grant_id").notNull(),
  ownerId: text("owner_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  ownerFingerprint: text("owner_fingerprint").notNull(),
  issuedAt: timestamp("issued_at").notNull(),
});

export const aiCenter = pgTable("ai_center", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id, {onDelete:"cascade"}),
  revision: integer("revision").notNull().default(1),
  settings: jsonb("settings").notNull(),
});

// NFS-e Nacional. A tabela fiscal_invoice e seus documentos são lidos no
// servidor por SQL parametrizado com escopo de organização (0184 e 0263).
export const fiscalSigner = pgTable("fiscal_signer", {
  organizationId: text("organization_id").primaryKey().references(() => organization.id,{ onDelete:"cascade" }),
  cnpj: text("cnpj").notNull(),
  fingerprint: text("fingerprint").notNull(),
  expiresAt: timestamp("expires_at", {withTimezone:true}).notNull(),
  credentialCipher: text("credential_cipher").notNull(),
  credentialIv: text("credential_iv").notNull(),
  credentialTag: text("credential_tag").notNull(),
  tested: text("tested"),
});

export const fiscalDpsCounter = pgTable("fiscal_dps_counter", {
  organizationId: text("organization_id").notNull().references(() => organization.id,{ onDelete:"cascade" }),
  environment: text("environment").notNull(),
  cnpj: text("cnpj").notNull(),
  series: text("series").notNull(),
  nextNumber: bigint("next_number",{mode:"bigint"}).notNull(),
}, (t)=>[
  primaryKey({columns:[t.organizationId,t.environment,t.cnpj,t.series]}),
  check("fiscal_dps_counter_environment_check",sql`${t.environment} in ('sandbox','production')`),
  check("fiscal_dps_counter_next_number_check",sql`${t.nextNumber} > 0`),
]);

export const fiscalAudit = pgTable("fiscal_audit", {
  id: bigserial("id",{mode:"bigint"}).primaryKey(),
  organizationId: text("organization_id").notNull().references(() => organization.id,{ onDelete:"cascade" }),
  invoiceId: uuid("invoice_id"),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  environment: text("environment"),
  state: text("state"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
},(t)=>[index("fiscal_audit_by_invoice").on(t.organizationId,t.invoiceId,t.createdAt.desc())]);
