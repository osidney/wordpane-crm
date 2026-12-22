import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { headers, cookies } from "next/headers";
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

export async function issuePortalCode(org: string, email: string, resetFor?: string) {
  const db = getSql();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const issued = await db.begin(async tx => {
    const [member] = await tx<{ id: string; name: string }[]>`
      select m.id,c.name from customer_portal_member m
      join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
      join settings_module sm on sm.organization_id=m.organization_id and sm.module='customer_portal'
      where m.organization_id=${org} and m.email=${email} and m.active for share of m,sm,c`;
    if (!member || (resetFor && member.id !== resetFor)) return;
    const digest = codeHash(org, member.id, resetFor ? "reset:" + code : code);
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
    org, to: email, name: issued.name, kind: resetFor ? "portalPasswordCode" : "portalCode", code, url: portalUrl(),
  }).catch(() => false);
  if (!delivered) {
    await db`delete from customer_portal_code where organization_id=${org} and member_id=${issued.id} and digest=${issued.digest}`;
  }
}

export function describeDevice(ua: string) {
  const browser = /Edg/i.test(ua) ? "Edge" : /Firefox|FxiOS/i.test(ua) ? "Firefox" : /Chrome|CriOS/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "Navegador";
  const system = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Macintosh/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "";
  return system ? browser + " · " + system : browser;
}

export function verifyPortalCode(org: string, email: string, code: string, password?: string) {
  return authenticate(org,email,{code,password});
}

export async function verifyPortalPassword(org: string, email: string, password: string) {
  const [account] = await getSql()<{password_hash:string|null}[]>`select password_hash from customer_portal_member
    where organization_id=${org} and email=${email} and active`;
  if(!account?.password_hash){
    // Match the work of a real sign-in without revealing whether password login is configured.
    await hashPassword(password);
    return false;
  }
  if(!await verifyPassword({hash:account.password_hash,password}))return false;
  return authenticate(org,email,{existingHash:account.password_hash});
}

export async function resetPortalPassword(member:PortalMember,code:string,password:string,twoStep=false,currentPassword?:string){
  return authenticate(member.org,member.email,{code,resetFor:member.id,newHash:await hashPassword(password),twoStep,password:currentPassword});
}

async function authenticate(org:string,email:string,auth:{code:string;resetFor?:string;newHash?:string;twoStep?:boolean;password?:string}|{existingHash:string}){
  if ("code" in auth && !/^\d{6}$/.test(auth.code)) return false;
  const device=describeDevice((await headers()).get("user-agent")??"");
  const cookie = portalSessionCookie();
  const token = randomBytes(32).toString("base64url");
  const currentToken = "resetFor" in auth && auth.resetFor ? (await cookies()).get(cookie.name)?.value : undefined;
  const verified = await getSql().begin(async tx => {
    const [record]=await tx<{id:string;password_hash:string|null;two_step:boolean}[]>`
      select m.id,m.password_hash,m.two_step from customer_portal_member m
      join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
      join settings_module sm on sm.organization_id=m.organization_id and sm.module='customer_portal'
      where m.organization_id=${org} and m.email=${email} and m.active for update of m for share of sm,c`;
    if(!record)return false;
    if("existingHash" in auth){
      // Recheck under lock in case of a concurrent reset or revocation.
      if(record.two_step || record.password_hash!==auth.existingHash)return false;
    } else {
      if(auth.resetFor){
        if(auth.resetFor!==record.id || !currentToken)return false;
        const [current] = await tx`select 1 from customer_portal_session
          where organization_id=${org} and member_id=${record.id} and digest=${hash(currentToken)} and expires_at>now() for update`;
        if(!current)return false;
      }
      const [challenge]=await tx<{digest:string}[]>`select digest from customer_portal_code
        where organization_id=${org} and member_id=${record.id} and expires_at>now() and attempts<5 for update`;
      if(!challenge)return false;
      const expected=codeHash(org,record.id,auth.resetFor?"reset:"+auth.code:auth.code);
      if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(challenge.digest, "hex"))) {
        await tx`update customer_portal_code set attempts=attempts+1 where organization_id=${org} and member_id=${record.id}`;
        return false;
      }
      // Check both factors inside the locked challenge, including recovery and security changes.
      if(record.two_step && (!record.password_hash || !auth.password || auth.password.length>128 ||
        !await verifyPassword({ hash:record.password_hash,password:auth.password }))){
        await tx`update customer_portal_code set attempts=attempts+1 where organization_id=${org} and member_id=${record.id}`;
        return false;
      }
      await tx`delete from customer_portal_code where organization_id=${org} and member_id=${record.id}`;
      if(auth.newHash && auth.resetFor){
        await tx`update customer_portal_member set password_hash=${auth.newHash}, two_step=${auth.twoStep===true} where organization_id=${org} and id=${record.id}`;
        await tx`delete from customer_portal_session where organization_id=${org} and member_id=${record.id}`;
      }
    }
    await tx`delete from customer_portal_session where organization_id=${org} and member_id=${record.id} and expires_at<=now()`;
    await tx`insert into customer_portal_session(organization_id,member_id,digest,expires_at,device,started_at)
      values(${org},${record.id},${hash(token)},now()+${sessionSeconds} * interval '1 second',${device},now())`;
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

export async function portalSecurity(member:PortalMember){
  const token=(await cookies()).get(portalSessionCookie().name)?.value??"";
  const sessions=await getSql()<{session_id:string;current_session:boolean;device:string;started_at:Date|null;has_password:boolean;two_step:boolean}[]>`
    select p.session_id,p.digest=${hash(token)} as current_session,p.device,p.started_at,m.password_hash is not null as has_password,m.two_step
    from customer_portal_session p join customer_portal_member m on m.organization_id=p.organization_id and m.id=p.member_id
    where p.organization_id=${member.org} and p.member_id=${member.id} and m.active and p.expires_at>now()
    order by current_session desc,p.started_at desc nulls last`;
  return sessions;
}

export async function endOtherPortalSession(member:PortalMember,id:string){
  const token=(await cookies()).get(portalSessionCookie().name)?.value;
  if(!token)return false;
  const rows=await getSql()`delete from customer_portal_session
    where organization_id=${member.org} and member_id=${member.id} and session_id=${id} and digest<>${hash(token)}
    returning session_id`;
  return rows.length>0;
}
