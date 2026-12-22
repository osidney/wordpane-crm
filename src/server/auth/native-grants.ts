import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const connection = z.object({
  challenge: token,
  state: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/),
}).strict();
export const exchange = z.object({
  code: token,
  verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
}).strict();

export function supportedOrigin(origin: string) {
  const url = new URL(origin);
  return url.protocol === "https:" || (url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
}

export function callback(state: string, code?: string) {
  const url = new URL("wordpanecrm://auth/callback");
  url.searchParams.set("state", state);
  if (code) url.searchParams.set("code", code);
  else url.searchParams.set("error", "access_denied");
  return url.href;
}

type RequestData = z.infer<typeof connection>;
export function signConsent(session: string, params: RequestData, expires: number) {
  const env = getEnv();
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(JSON.stringify(["native-consent-v1", env.APP_BASE_URL, session, params.challenge, params.state, expires]))
    .digest("base64url");
}

export function validConsent(session: string, params: RequestData, expires: number, signature: string) {
  return Number.isSafeInteger(expires) && expires > Date.now() && token.safeParse(signature).success &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(signConsent(session, params, expires)));
}

export function s256(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

// The verification PK couples the code to the challenge and to this installation.
// Only a digest and a session id (never the source token) reach the database.
function grantId(code: string, challenge: string) {
  return "native:" + s256(JSON.stringify([getEnv().APP_BASE_URL, code, challenge]));
}

export async function issueGrant(sessionId: string, challenge: string) {
  const code = randomBytes(32).toString("base64url");
  const sql = getSql();
  await sql`delete from verification where identifier='native-app:v1' and expires_at<=now()`;
  await sql`insert into verification (id, identifier, value, expires_at)
    values (${grantId(code, challenge)}, 'native-app:v1', ${sessionId}, now()+interval '90 seconds')`;
  return code;
}

export async function redeemGrant({ code, verifier }: z.infer<typeof exchange>) {
  const [record] = await getSql()<{ userId: string; org: string }[]>`
    delete from verification v using "session" s, member m
    where v.id=${grantId(code, s256(verifier))} and v.identifier='native-app:v1'
      and v.expires_at>now() and s.id=v.value and s.expires_at>now()
      and m.user_id=s.user_id and m.organization_id=s.active_organization_id
      and not m.team_invitation_pending
    returning s.user_id as "userId", m.organization_id as org`;
  return record ?? null;
}
