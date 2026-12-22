import { createHash } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation, readCrmAccess } from "@/server/access/scope";
import { deliver, pushConfig } from "./fcm";

export const preference = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }).strict(),
  z
    .object({
      enabled: z.literal(true),
      platform: z.enum(["android", "ios"]),
      projectId: z.string().min(1).max(64),
      token: z.string().regex(/^[a-zA-Z0-9_:.-]{32,4096}$/),
    })
    .strict(),
]);

export async function registration(
  org: string,
  user: string,
  id: string,
  project: string,
  input?: z.infer<typeof preference>,
) {
  const sql = getSql();
  if (!input) {
    const [row] =
      await sql`select 1 from native_push where organization_id=${org}
      and session_id=${id} and project_id=${project}`;
    return !!row;
  }
  if (!input.enabled) {
    await sql`delete from native_push where organization_id=${org} and session_id=${id}`;
    return false;
  }
  const hash = createHash("sha256").update(input.token).digest("hex");
  const sealed = JSON.stringify(encryptSecret(input.token));
  return sql.begin(async (tx) => {
    const [member] =
      await tx`select m.id from member m join "session" s on s.user_id=m.user_id
      and s.active_organization_id=m.organization_id
      where m.organization_id=${org} and m.user_id=${user} and not m.team_invitation_pending
      and s.id=${id} and s.expires_at>now() for update of s`;
    if (!member) return false;
    await tx`delete from native_push where organization_id=${org} and session_id=${id}`;
    await tx`insert into native_push (organization_id,session_id,member_id,project_id,platform,fingerprint,encrypted_token)
      values (${org},${id},${member.id},${project},${input.platform},${hash},${sealed})
      on conflict (organization_id,project_id,fingerprint) do update
      set session_id=excluded.session_id,member_id=excluded.member_id,platform=excluded.platform,
          encrypted_token=excluded.encrypted_token,updated_at=now()`;
    return true;
  });
}

type Recipient = {
  role: string;
  user_id: string;
  session_id: string;
  encrypted_token: string;
};
export async function allowed(
  org: string,
  conversation: string,
  recipient: Pick<Recipient, "role" | "user_id">,
) {
  if (recipient.role === "owner") return true;
  const access = await readCrmAccess(org, recipient.user_id);
  const viewer = {
    organizationId: org,
    userId: recipient.user_id,
    role: recipient.role,
    access,
  };
  return (
    canUseModule(viewer, "inbox") &&
    (await canReadConversation(viewer, conversation))
  );
}

export async function notifyInbox(org: string, conversation: string) {
  const config = pushConfig();
  if (!config) return;
  const sql = getSql();
  const recipients = await sql<Recipient[]>`
    select m.role,m.user_id,n.session_id,n.encrypted_token from native_push n
    join "session" s on s.id=n.session_id and s.active_organization_id=n.organization_id
    join member m on m.id=n.member_id and m.organization_id=n.organization_id and m.user_id=s.user_id
    join conversation c on c.organization_id=n.organization_id and c.id=${conversation}
    where n.organization_id=${org} and n.project_id=${config.projectId} and s.expires_at>now()
      and not m.team_invitation_pending and not c.is_test and not c.archived`;
  for (let i = 0; i < recipients.length; i += 6) {
    await Promise.all(
      recipients.slice(i, i + 6).map(async (row) => {
        try {
          if (!(await allowed(org, conversation, row))) return;
          const result = await deliver(
            config,
            decryptSecret(JSON.parse(row.encrypted_token)),
          );
          if (result === "remove") {
            await sql`delete from native_push where organization_id=${org}
            and session_id=${row.session_id} and encrypted_token=${row.encrypted_token}`;
          }
        } catch {
          console.warn("[push] Falha ao entregar aviso.");
        }
      }),
    );
  }
}
