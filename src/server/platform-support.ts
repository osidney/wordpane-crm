import { createHash, randomUUID } from "node:crypto";
import type { Sql } from "postgres";
import { z } from "zod";
import { openEnvelope, seal } from "@/server/platform-envelope";
import { canUseModule, hasPermission } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";

const activation = z.strictObject({
  id: z.uuid(), origin: z.string().max(300), grant: z.uuid(), nonce: z.uuid(), issued: z.number().int(),
});
const ticket = z.uuid();
const message = z.string().trim().min(1).max(6000).refine(v => !v.includes("\u0000"));
export const supportWrite = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("reply"), ticket, clientId: z.uuid(), message }),
  z.strictObject({ action: z.literal("close"), ticket, clientId: z.uuid() }),
]);
type Command = {action: "list"; page: number; status?: "open" | "waiting_customer"} |
  {action: "detail"; ticket: string; page: number} | {action: "summary"} | z.infer<typeof supportWrite>;

function trusted(origin: string) {
  if (origin !== (process.env.WORDPANE_SUPPORT_PLATFORM_ORIGIN ?? "https://cliente.wordpanecrm.com.br")) return false;
  const url = new URL(origin);
  return url.protocol === "https:" && url.origin === origin;
}

async function ownerIdentity(sql: Sql) {
  const rows = await sql<{org:string; owner:string; email:string; member:string}[]>`
    select m.organization_id as org, u.id as owner, u.email, m.id as member
    from member m join "user" u on u.id=m.user_id
    where m.role='owner' and not m.team_invitation_pending
      and not exists (select 1 from organization o where o.id<>m.organization_id) limit 2`;
  if (rows.length !== 1) return null;
  const { org, owner, member, email } = rows[0]!;
  const fingerprint = createHash("sha256").update(JSON.stringify([org, owner, member, email])).digest("hex");
  return {org, owner, fingerprint};
}

// O painel só confirma o destino após receber a prova da instalação correta.
export async function acceptSupport(sql: Sql, secret: string, body: string) {
  const data = activation.parse(openEnvelope(secret, "support:activate:v1", body));
  if (!trusted(data.origin) || Math.abs(Date.now()-data.issued)>60000) throw Error("Origem indisponível");
  const identity = await ownerIdentity(sql);
  if (!identity) throw Error("Instalação indisponível");
  const [saved] = await sql`insert into platform_support_destination
    (organization_id,installation_id,origin,grant_id,owner_id,owner_fingerprint,issued_at)
    values(${identity.org},${data.id},${data.origin},${data.grant},${identity.owner},${identity.fingerprint},${new Date(data.issued)})
    on conflict (organization_id) do update set installation_id=excluded.installation_id,origin=excluded.origin,
      grant_id=excluded.grant_id,owner_id=excluded.owner_id,owner_fingerprint=excluded.owner_fingerprint,issued_at=excluded.issued_at
    where platform_support_destination.issued_at < excluded.issued_at returning 1`;
  if (!saved) throw Error("Ativação expirada");
  return seal(secret, "support:ready:v1:"+data.nonce, { ready: true, grant: data.grant });
}

export class SupportFailure extends Error {
  constructor(readonly status: number) { super("Suporte indisponível"); }
}

export async function consultSupport(sql: Sql, secret: string, session: SessionContext, command: Command, send = fetch) {
  const write = command.action === "reply" || command.action === "close";
  if (!hasPermission(session, "platformSupport") || !canUseModule(session, "inbox", write)) throw new SupportFailure(403);
  const [row] = await sql<{installation_id:string; origin:string; grant_id:string; owner_id:string; owner_fingerprint:string; id:string; name:string}[]>`
    select d.installation_id,d.origin,d.grant_id,d.owner_id,d.owner_fingerprint,m.id,u.name
    from platform_support_destination d join member m on m.organization_id=d.organization_id
    join "user" u on u.id=m.user_id where d.organization_id=${session.organizationId}
    and m.user_id=${session.userId} and m.role=${session.role} and not m.team_invitation_pending`;
  if (!row || !trusted(row.origin)) throw new SupportFailure(403);
  const owner = await ownerIdentity(sql);
  if (!owner || owner.org !== session.organizationId || owner.owner !== row.owner_id || owner.fingerprint !== row.owner_fingerprint)
    throw new SupportFailure(403);
  const nonce = randomUUID();
  const body = seal(secret, "support:query:v1", {
    grant: row.grant_id, nonce, issued: Date.now(), actor: { id: row.id, name: row.name.slice(0,160) }, command,
  });
  const res = await send(row.origin + "/api/internal/support", {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", Origin: row.origin },
    body: JSON.stringify({ id: row.installation_id, body }),
  });
  if (!res.ok) throw new SupportFailure(res.status);
  const payload = z.strictObject({body:z.string()}).parse(await res.json());
  return z.record(z.string(),z.unknown()).parse(openEnvelope(secret,"support:result:v1:"+nonce,payload.body));
}
