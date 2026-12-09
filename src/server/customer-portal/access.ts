import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { hostOnlyCookieAttributes, strictBrowserAuthEnabled } from "@/lib/auth/browser-boundary";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { resolveInstanceOrg } from "@/server/bot/auth";
import { sendAccountEmail } from "@/server/mail/smtp";
import { z } from "zod";

export const emailInput = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const portalRole = z.enum(["manager", "support", "finance"]);
export type PortalRole = z.infer<typeof portalRole>;
export type PortalMember = { id: string; org: string; contactId: string; email: string; role: PortalRole; name: string };

const legacyCookieName = "wordpane_customer_portal";
const sessionSeconds = 7 * 24 * 60 * 60;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export function portalUrl(path = "") {
  return new URL("/portal" + path, getEnv().APP_BASE_URL).href;
}

function portalSessionCookie() {
  if (strictBrowserAuthEnabled()) {
    return { name: "__Host-wordpane_customer_portal", attributes: hostOnlyCookieAttributes(getEnv().APP_BASE_URL) };
  }
  return {
    name: legacyCookieName,
    attributes: { httpOnly: true, secure: new URL(portalUrl()).protocol === "https:", path: "/portal" },
  };
}

export async function portalEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='customer_portal'`;
  return !!row;
}

export async function portalOrganization() {
  const org = await resolveInstanceOrg();
  return org && await portalEnabled(org) ? org : null;
}

export function portalPermissions(role: PortalRole) {
  return { support: role !== "finance", finance: role !== "support", manage: role === "manager" };
}

function codeHash(org: string, member: string, code: string) {
  return createHmac("sha256", getEnv().BETTER_AUTH_SECRET)
    .update(JSON.stringify(["customer-portal", org, member, code])).digest("hex");
}

export async function issuePortalCode(org: string, email: string) {
  const db = getSql();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const issued = await db.begin(async tx => {
    const [member] = await tx<{ id: string; name: string }[]>`
      select m.id,c.name from customer_portal_member m
      join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
      join settings_module sm on sm.organization_id=m.organization_id and sm.module='customer_portal'
      where m.organization_id=${org} and m.email=${email} and m.active for share of m,sm,c`;
    if (!member) return;
    const digest = codeHash(org, member.id, code);
    const [saved] = await tx`
      insert into customer_portal_code (organization_id,member_id,digest,expires_at)
      values (${org},${member.id},${digest},now()+interval '10 minutes')
      on conflict (organization_id,member_id) do update set digest=excluded.digest,
        issued_at=now(),expires_at=excluded.expires_at,attempts=0
      where customer_portal_code.issued_at <= now()-interval '60 seconds'
      returning member_id`;
    if (saved) return { ...member, digest };
  });
  if (!issued) return;
  const delivered = await sendAccountEmail({
    org, to: email, name: issued.name, kind: "portalCode", code, url: portalUrl(),
  }).catch(() => false);
  if (!delivered) {
    await db`delete from customer_portal_code where organization_id=${org} and member_id=${issued.id} and digest=${issued.digest}`;
  }
}

export async function verifyPortalCode(org: string, email: string, code: string) {
  const cookie = portalSessionCookie();
  const token = randomBytes(32).toString("base64url");
  const verified = await getSql().begin(async tx => {
    const [record] = await tx<{ id: string; digest: string }[]>`
      select m.id,p.digest from customer_portal_code p
      join customer_portal_member m on m.organization_id=p.organization_id and m.id=p.member_id and m.active
      join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
      join settings_module sm on sm.organization_id=m.organization_id and sm.module='customer_portal'
      where m.organization_id=${org} and m.email=${email} and p.expires_at>now() and p.attempts<5
      for update of p for share of m,sm,c`;
    if (!record) return false;
    const expected = codeHash(org, record.id, code);
    if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(record.digest, "hex"))) {
      await tx`update customer_portal_code set attempts=attempts+1 where organization_id=${org} and member_id=${record.id}`;
      return false;
    }
    await tx`delete from customer_portal_code where organization_id=${org} and member_id=${record.id}`;
    await tx`delete from customer_portal_session where organization_id=${org} and member_id=${record.id} and expires_at<=now()`;
    await tx`insert into customer_portal_session(organization_id,member_id,digest,expires_at)
      values(${org},${record.id},${hash(token)},now()+${sessionSeconds} * interval '1 second')`;
    return true;
  });
  if (verified) {
    (await cookies()).set(cookie.name, token, {
      ...cookie.attributes, sameSite: "lax", maxAge: sessionSeconds,
    });
  }
  return verified;
}

export async function portalSession(org: string) {
  const token = (await cookies()).get(portalSessionCookie().name)?.value;
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const [member] = await getSql()<PortalMember[]>`
    select m.id,m.organization_id as org,m.contact_id as "contactId",m.email,m.role,c.name
    from customer_portal_session p
    join customer_portal_member m on m.organization_id=p.organization_id and m.id=p.member_id and m.active
    join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
    join settings_module sm on sm.organization_id=m.organization_id and sm.module='customer_portal'
    where p.organization_id=${org} and p.digest=${hash(token)} and p.expires_at>now()`;
  return member ?? null;
}

export async function endPortalSession(org: string | null) {
  const jar = await cookies();
  const cookie = portalSessionCookie();
  const token = jar.get(cookie.name)?.value;
  if (org && token) {
    await getSql()`delete from customer_portal_session where organization_id=${org} and digest=${hash(token)}`;
  }
  const attributes = cookie.name === legacyCookieName ? { path: "/portal" } : cookie.attributes;
  jar.set(cookie.name, "", { ...attributes, maxAge: 0 });
}
