import { test, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import postgres from "postgres";
import {
  describeDevice,
  issuePortalCode,
  verifyPortalCode,
  verifyPortalPassword,
  resetPortalPassword,
  portalSession,
  portalSecurity,
  endOtherPortalSession,
} from "@/server/customer-portal/access";
import { revokePortalMember } from "@/server/customer-portal/members";
const db = postgres("postgres://postgres:postgres@127.0.0.1:5432/vocero", {
  max: 1,
  connection: { search_path: "pg_temp,pg_catalog" },
  onnotice: () => {},
});
let token = "",
  code = "";
vi.mock("@/lib/db", () => ({ getSql: () => db }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    APP_BASE_URL: "https://example.test",
    BETTER_AUTH_SECRET: "local-test-fixture",
  }),
}));
vi.mock("@/server/bot/auth", () => ({ resolveInstanceOrg: () => "a" }));
vi.mock("@/server/mail/smtp", () => ({
  sendAccountEmail: async (payload: { code: string }) => {
    code = payload.code;
    return true;
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "user-agent": "Chrome Macintosh" }),
  cookies: async () => ({
    get: () => ({ value: token }),
    set: (_: string, t: string) => {
      token = t;
    },
  }),
}));
test("device labels use a fixed vocabulary", () => {
  expect(describeDevice("Edg/1 Chrome Windows")).toBe("Edge · Windows");
  expect(describeDevice("Chrome Macintosh")).toBe("Chrome · macOS");
  expect(describeDevice("unknown")).toBe("Navegador");
});
test.runIf(process.env.ACADEMY_LOCAL_TEST === "1")(
  "OTP, password reset, rotation and session isolation",
  async () => {
    try {
      await db.unsafe(`create temp table organization(id text primary key);
 create temp table contact(organization_id text,id text primary key,name text,archived_at timestamptz);
 create temp table settings_module(organization_id text,module text);
 insert into organization values('a');
 insert into contact values('a','x','Teste',null);
 insert into settings_module values('a','customer_portal');`);
      await db.unsafe(
        readFileSync("drizzle/0108_customer_portal.sql", "utf8")
          .split("CREATE TABLE customer_portal_request")[0]!
          .replaceAll("CREATE TABLE", "CREATE TEMP TABLE"),
      );
      await db.unsafe(readFileSync("drizzle/0211_portal_security.sql", "utf8"));
      await db.unsafe(readFileSync("drizzle/0213_portal_two_step.sql", "utf8"));
      const email = "portal@example.test",
        password = "minha senha de teste";
      await db`insert into customer_portal_member(organization_id,email,contact_id,role) values('a',${email},'x','support')`;
      await issuePortalCode("a", email);
      expect(await verifyPortalCode("a", email, code)).toBe(true);
      const original = token,
        member = (await portalSession("a"))!;
      expect(member.role).toBe("support");
      await issuePortalCode("a", email);
      expect(await resetPortalPassword(member, code, password)).toBe(false);
      await db`update customer_portal_code set issued_at=now()-interval '2 minutes'`;
      await issuePortalCode("a", email, member.id);
      expect(await verifyPortalCode("a", email, code)).toBe(false);
      expect(await resetPortalPassword(member, code, password)).toBe(true);
      expect(await resetPortalPassword(member, code, password)).toBe(false);
      const updated = token;
      token = original;
      expect(await portalSession("a")).toBeNull();
      expect(await verifyPortalPassword("a", email, password + "x")).toBe(
        false,
      );
      expect(await verifyPortalPassword("a", email, password)).toBe(true);
      const sessions = await portalSecurity(member);
      expect(sessions.length).toBe(2);
      expect(sessions[0]?.has_password).toBe(true);
      expect(await endOtherPortalSession(member, sessions[0]!.session_id)).toBe(
        false,
      );
      expect(
        await endOtherPortalSession(
          { ...member, org: "b" },
          sessions[1]!.session_id,
        ),
      ).toBe(false);
      expect(await endOtherPortalSession(member, sessions[1]!.session_id)).toBe(
        true,
      );
      const valid = token;
      token = updated;
      expect(await portalSession("a")).toBeNull();
      await issuePortalCode("a", email, member.id);
      expect(await resetPortalPassword(member, code, password)).toBe(false);
      token = valid;
      expect((await portalSecurity(member))[0]?.two_step).toBe(false);
      expect(await resetPortalPassword(member, code, password, true)).toBe(
        true,
      );
      expect((await portalSecurity(member))[0]?.two_step).toBe(true);
      token = "";
      expect(await verifyPortalPassword("a", email, password)).toBe(false);
      await issuePortalCode("a", email);
      expect(await verifyPortalCode("a", email, code)).toBe(false);
      expect(await verifyPortalCode("a", email, code, "wrong")).toBe(false);
      expect(await portalSession("a")).toBeNull();
      expect(await verifyPortalCode("a", email, code, password)).toBe(true);
      expect(await verifyPortalCode("a", email, code, password)).toBe(false);
      await issuePortalCode("a", email, member.id);
      expect(await resetPortalPassword(member, code, password, false)).toBe(
        false,
      );
      expect(
        await resetPortalPassword(member, code, password, false, password),
      ).toBe(true);
      expect(await verifyPortalPassword("a", email, password)).toBe(true);
      await issuePortalCode("a", email, member.id);
      expect(await resetPortalPassword(member, code, password, true)).toBe(
        true,
      );
      await revokePortalMember("a", member.id);
      await db`update customer_portal_member set active=true where organization_id='a'`;
      expect(await verifyPortalPassword("a", email, password)).toBe(false);
      await issuePortalCode("a", email);
      expect(await verifyPortalCode("a", email, code)).toBe(true);
      expect((await portalSecurity(member))[0]?.two_step).toBe(false);
    } finally {
      await db.end();
    }
  },
  30000,
);
