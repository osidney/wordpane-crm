import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  audienceDetail,
  audiencePreview,
  canSendBatch,
  canSendTo,
  recipients,
  saveList,
  setConsent,
  suppress,
} from "@/server/email-marketing/audience";
import { encryptSecret } from "@/lib/crypto";

const url = process.env.EMAIL_AUDIENCE_TEST_DATABASE || "";
const schemaName = "qa_email_" + randomUUID().replaceAll("-", "");
let db: ReturnType<typeof postgres>;
vi.mock("@/lib/env", () => ({ getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }) }));
vi.mock("@/lib/db", async (actual) => ({ ...(await actual<typeof import("@/lib/db")>()), getSql: () => db }));

describe.runIf(/^postgresql:\/\/postgres:[a-zA-Z0-9_-]+@127\.0\.0\.1:\d+\/qa_email$/.test(url))(
  "Público em PostgreSQL isolado",
  () => {
    const org = "one",
      label = randomUUID(),
      email = "ana@example.com",
      filter = { match: "all", rules: [] } as const;
    const grant = (id: string, address = email) =>
      setConsent(org, "owner", {
        op: "grant",
        contactId: id,
        email: address,
        evidence: { date: "2025-01-01", source: "Ficha assinada", confirmed: true },
      });
    const preview = () =>
      audiencePreview(org, {
        op: "preview",
        filter: { ...filter, rules: [] },
        tab: "all",
        page: 1,
        search: "",
      });
    beforeAll(async () => {
      db = postgres(url, { max: 1, onnotice: () => {} });
      await db.unsafe(`create schema ${schemaName}; set search_path to ${schemaName};
   create table organization(id text primary key);
   create table contact(id text primary key,name text,organization_id text,archived_at timestamp,wa_identity text default '',directory_profile jsonb,phone text,notes text,ai_paused boolean default false,ficha jsonb);
   create table billing_profile(organization_id text,contact_id text,details jsonb);
   create table conversation(organization_id text,contact_id text,is_test boolean);
   create table crm_label(id uuid,name text,organization_id text,archived boolean default false);
   create table crm_contact_label(organization_id text,contact_id text,label_id uuid,expires_at timestamptz);
   create table pipeline_stage(id text,organization_id text,kind text);
   create table lead(id text,contact_id text,organization_id text,stage_id text,removed_from_funnel_at timestamp);
   create table lead_stage_event(lead_id text,organization_id text,contact_id text,to_stage_kind text,occurred_at timestamp,approximate boolean default false);
   create function crm_label_audience(org text,ct text,lab uuid,sid uuid) returns boolean language sql as $$ select ct!='blocked' $$;
   insert into organization values('one'),('two');
   insert into contact(id,name,organization_id) values ('a','Ana','one'),('b','Beatriz','one'),('c','Carlos','one'),('d','Dora','two'),('arch','Arquivado','one'),('test','Teste','one'),('blocked','Bloqueado','one');
   insert into conversation values('one','test',true);
   update contact set archived_at=now() where id='arch';
   insert into pipeline_stage values('stage','one','won');
   insert into lead values('l','a','one','stage',null);
   insert into lead_stage_event(lead_id,organization_id,contact_id,to_stage_kind,occurred_at) values('l','one','a','won',now()-interval '5 days');`);
      for (const m of ["0251_email_marketing", "0252_email_audience"]) {
        await db.unsafe(readFileSync("drizzle/" + m + ".sql", "utf8"));
      }
      await db`update contact set directory_profile=${db.json(encryptSecret(JSON.stringify({ email: "Ana@Example.com", state: "São Paulo" })))} where id!='c'`;
      await db`insert into crm_label(id,name,organization_id) values(${label},'VIP','one')`;
      await db`insert into crm_contact_label values('one','a',${label})`;
    });
    afterAll(async () => {
      if (db) {
        await db.unsafe(`drop schema if exists ${schemaName} cascade`);
        await db.end();
      }
    });
    it("preserva as permissões, deduplica, valida a etiqueta e revalida antes de entregar", async () => {
      drizzle(db); // Auth initializes Drizzle before API handlers and changes the postgres.js serializers.
      const initial = await preview();
      expect(initial.counts).toMatchObject({ missing: 2, yes: 0, blocked: 1, invalid: 1 });
      expect(initial.rows[0]).toMatchObject({ region: "SP", orders: 1, days: 5 });
      await expect(grant("d")).rejects.toThrow();
      await expect(grant("a", "wrong@example.com")).rejects.toThrow();
      await expect(grant("blocked")).rejects.toThrow();
      await grant("a");
      await grant("b");
      expect((await preview()).counts).toMatchObject({ yes: 1, duplicate: 1 });
      const { id } = await saveList(org, "owner", {
        op: "save",
        name: "Compradores",
        filter: {
          match: "all",
          rules: [
            { field: "tag", value: label, inverse: false },
            { field: "orders", value: 1, inverse: false },
          ],
        },
      });
      expect(await recipients(org, id)).toEqual([{ contactId: "a", email, name: "Ana" }]);
      expect(
        await canSendBatch(org, [
          { contactId: "a", email },
          { contactId: "b", email: "bad@example.com" },
        ]),
      ).toEqual(new Set(["a:" + email]));
      expect(await canSendTo("two", "a", email)).toBe(false);
      expect((await audienceDetail(org, "a", true)).events[0]?.label).toContain("Ficha assinada");
      await expect(recipients("two", id)).rejects.toThrow();
      await db`update crm_label set archived=true`;
      await expect(recipients(org, id)).rejects.toThrow(/etiqueta/);
      await db`update contact set directory_profile=${JSON.stringify(encryptSecret(JSON.stringify({ email: "novo@example.com" })))}::text::jsonb where id='b'`;
      expect(await canSendTo(org, "b", "novo@example.com")).toBe(false);
      expect(await canSendTo(org, "b", email)).toBe(false);
      await db`update contact set directory_profile=(select directory_profile from contact where id='a') where id='b'`;
      await suppress(org, email.toUpperCase(), "unsubscribe");
      await suppress(org, email, "unsubscribe");
      expect(await canSendTo(org, "a", email)).toBe(false);
      expect(await canSendTo(org, "b", email)).toBe(false);
      await expect(grant("a")).rejects.toThrow();
      expect((await preview()).counts.yes).toBe(0);
    });
  },
);
