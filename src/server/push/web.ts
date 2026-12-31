import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { readCrmAccess } from "@/server/access/scope";
import { topics, topicModule, type Topic } from "@/lib/pwa-topics";
import { createHash } from "node:crypto";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import webpush from "web-push";
import { allowed } from "./native";
import { getEnv } from "@/lib/env";

const publicKey = z.string().regex(/^B[A-Za-z0-9_-]{86}$/);
const subscription = z
  .object({
    endpoint: z
      .string()
      .max(4096)
      .regex(
        /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)\/[^\s#\\]+$/,
      ),
    expirationTime: z.number().positive().nullish(),
    keys: z
      .object({
        auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
        p256dh: publicKey,
      })
      .strict(),
  })
  .strict();

export function pushConfig() {
  if (process.env.PWA_PUSH !== "on") return;
  const {
    PWA_VAPID_SUBJECT: subject,
    PWA_VAPID_PUBLIC_KEY: key,
    PWA_VAPID_PRIVATE_KEY: privateKey,
  } = process.env;
  if (
    !subject?.startsWith("mailto:") ||
    !z.string().email().safeParse(subject.slice(7)).success ||
    !key ||
    !publicKey.safeParse(key).success ||
    !privateKey ||
    !/^[A-Za-z0-9_-]{43}$/.test(privateKey)
  )
    return;
  const url = new URL(getEnv().APP_BASE_URL);
  if (
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1"].includes(url.hostname)
  )
    return;
  return { subject, publicKey: key, privateKey };
}

export const preference = z.discriminatedUnion("enabled", [
  z.object({ enabled: z.literal(false) }).strict(),
  z.object({ enabled: z.literal(true), subscription }).strict(),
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
    const [row] = await sql`select 1 from pwa_push where organization_id=${org}
      and session_id=${id} and public_key=${project}`;
    return !!row;
  }
  if (!input.enabled) {
    await sql`delete from pwa_push where organization_id=${org} and session_id=${id}`;
    return false;
  }
  const hash = createHash("sha256")
    .update(input.subscription.endpoint)
    .digest("hex");
  const sealed = JSON.stringify(
    encryptSecret(JSON.stringify(input.subscription)),
  );
  return sql.begin(async (tx) => {
    const [member] =
      await tx`select m.id from member m join "session" s on s.user_id=m.user_id
      and s.active_organization_id=m.organization_id
      where m.organization_id=${org} and m.user_id=${user} and not m.team_invitation_pending
      and s.id=${id} and s.expires_at>now() for update of s`;
    if (!member) return false;
    await tx`delete from pwa_push where organization_id=${org} and session_id=${id}`;
    await tx`insert into pwa_push (organization_id,session_id,member_id,public_key,fingerprint,encrypted_subscription)
      values (${org},${id},${member.id},${project},${hash},${sealed})
      on conflict (organization_id,public_key,fingerprint) do update
      set session_id=excluded.session_id,member_id=excluded.member_id,
          encrypted_subscription=excluded.encrypted_subscription,updated_at=now()`;
    return true;
  });
}

type Recipient = {
  role: string;
  user_id: string;
  session_id: string;
  encrypted_subscription: string;
};
export const topicInput = z
  .object({ topics: z.array(z.enum(topics)).max(topics.length) })
  .strict();
export async function preferences(viewer: SessionContext, selected?: Topic[]) {
  const sql = getSql();
  const availableTopics = topics.filter((k) =>
    canUseModule(viewer, topicModule[k]),
  );
  const org = viewer.organizationId,
    user = viewer.userId;
  const chosen = availableTopics.filter((k) => selected?.includes(k));
  const [member] = selected
    ? await sql`update member set pwa_topics=${sql.array(chosen)}::text[] where organization_id=${org} and user_id=${user} and not team_invitation_pending returning pwa_topics`
    : await sql`select pwa_topics from member where organization_id=${org} and user_id=${user} and not team_invitation_pending`;
  if (!member) throw new Error("Membro indisponível");
  return {
    availableTopics,
    topics: availableTopics.filter((k) => member.pwa_topics.includes(k)),
  };
}

export function notifyInbox(org: string, conversation: string) {
  return deliver(org, { type: "inbox", conversationId: conversation });
}
type Reminder = Exclude<Topic, "inbox">;
type Check = (viewer: SessionContext) => Promise<boolean>;
export function notifyEvent(
  org: string,
  type: Reminder,
  eventKey: string,
  allowed: Check,
  since?: Date,
) {
  return deliver(org, { type, eventKey, check: allowed, since });
}
async function deliver(
  org: string,
  event:
    | { type: "inbox"; conversationId: string }
    | { type: Reminder; eventKey: string; check: Check; since?: Date },
) {
  const config = pushConfig();
  if (!config) return 0;
  let accepted = 0;
  const sql = getSql();
  const conversation = event.type === "inbox" ? event.conversationId : null;
  const since =
    event.type === "inbox" || !event.since
      ? null
      : new Date(event.since).toISOString();
  const payload = event.type === "inbox" ? event : { type: event.type };
  const hash =
    event.type === "inbox"
      ? null
      : createHash("sha256")
          .update(event.type + ":" + event.eventKey)
          .digest("hex");
  const recipients = await sql<Recipient[]>`
    select m.role,m.user_id,n.session_id,n.encrypted_subscription from pwa_push n
    join "session" s on s.id=n.session_id and s.active_organization_id=n.organization_id
    join member m on m.id=n.member_id and m.organization_id=n.organization_id and m.user_id=s.user_id
    left join conversation c on c.organization_id=n.organization_id and c.id=${conversation}
    where n.organization_id=${org} and n.public_key=${config.publicKey} and s.expires_at>now()
      and (n.updated_at at time zone 'UTC') <= coalesce(${since}::timestamptz,now()) and not m.team_invitation_pending and ${event.type}=any(m.pwa_topics)
      and (${conversation}::text is null or (c.id is not null and not c.is_test and not c.archived))`;
  for (let i = 0; i < recipients.length; i += 6) {
    await Promise.all(
      recipients.slice(i, i + 6).map(async (row) => {
        try {
          if (event.type === "inbox") {
            if (!(await allowed(org, event.conversationId, row))) return;
          } else {
            const viewer = {
              organizationId: org,
              userId: row.user_id,
              role: row.role,
              access: await readCrmAccess(org, row.user_id),
            };
            if (
              !canUseModule(viewer, topicModule[event.type]) ||
              !(await event.check(viewer))
            )
              return;
          }
          const target = subscription.parse(
            JSON.parse(decryptSecret(JSON.parse(row.encrypted_subscription))),
          );
          if (hash) {
            const claimed =
              await sql`insert into pwa_delivery (organization_id,session_id,event_hash)
              values (${org},${row.session_id},${hash}) on conflict do nothing returning 1`;
            if (!claimed.length) return;
          }
          try {
            await webpush.sendNotification(target, JSON.stringify(payload), {
              vapidDetails: config,
              TTL: 300,
              timeout: 8000,
            });
            accepted++;
          } catch (error) {
            const code = (error as { statusCode?: number }).statusCode;
            if (code !== 404 && code !== 410) {
              if (hash)
                await sql`delete from pwa_delivery where organization_id=${org} and session_id=${row.session_id} and event_hash=${hash}`;
              throw error;
            }
            await sql`delete from pwa_push where organization_id=${org}
            and session_id=${row.session_id} and encrypted_subscription=${row.encrypted_subscription}`;
          }
        } catch {
          console.warn("[pwa-push] Falha ao entregar aviso.");
        }
      }),
    );
  }
  return accepted;
}
