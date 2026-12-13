import { and, desc, eq, lt } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { checkRateLimit } from "@/lib/rate-limit";
import { conversationScope } from "@/server/access/scope";
import { connectionAllowed } from "@/server/channels/connection-access";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { instagramProfile } from "@/server/contact-photo";
import { instagramConnectionKey, showInstagramAutomations } from "@/server/instagram/automation-store";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { instagramAssetUrl, replyToInstagramComment, IG_TEXT_MAX_BYTES } from "@/server/instagram/send";
import { mismoOrigen } from "@/server/oauth/puerta";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("profiles"), before: z.string().max(120).optional() }),
  z.object({ action: z.literal("comments"), search: z.string().trim().max(100), offset: z.number().int().min(0).max(100000) }),
  z.object({ action: z.literal("private"), id: z.uuid(), text: z.string().trim().min(1).refine(v => Buffer.byteLength(v) <= IG_TEXT_MAX_BYTES) }),
]);
const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "private, no-store" } });

export const POST = withAuth(async (session, req: Request) => {
  const org = session.organizationId;
  const denied = () => apiError(403, "permission", "Sem permissão para acessar estes dados do Instagram.");
  if (!mismoOrigen(req) || !canUseModule(session, "inbox", true) ||
      !await connectionAllowed(session, "instagram:principal") || !(await enabledChannelsForOrg(org)).has("instagram")) return denied();
  const body = await parseBody(req, input);
  if (!body.ok) return body.response;
  const data = body.data;
  if (!checkRateLimit(`ig-directory:${org}:${session.userId}:${data.action}`, { max: data.action === "comments" ? 90 : 20, windowMs: 60000 }).allowed)
    return apiError(429, "limit", "Aguarde um minuto para tentar novamente.");
  const credentials = await getInstagramCredentialsByOrg(org);
  if (credentials?.status !== "connected") return apiError(409, "connection", "Reconecte o Instagram para continuar.");
  if (data.action === "profiles") {
    const v = schema.conversation, c = schema.contact;
    const rows = await getDb().select({ id: v.id, identity: c.waIdentity }).from(v)
      .innerJoin(c, and(eq(c.id, v.contactId), eq(c.organizationId, v.organizationId)))
      .where(scoped(v.organizationId, org, eq(v.channel, "instagram"), eq(c.channel, "instagram"), eq(v.isTest, false),
        conversationScope(session), data.before ? lt(v.id, data.before) : undefined))
      .orderBy(desc(v.id)).limit(9);
    const batch = rows.slice(0, 8);
    const pages = new Map();
    let partial = false;
    const profiles = await Promise.all(batch.map(async row => {
      const profile = row.identity.startsWith("ig:") ? await instagramProfile(credentials, row.identity.slice(3), pages).catch(() => null) : null;
      if (!profile?.username) partial = true;
      return { id: row.id, name: profile?.name, username: profile?.username, photo: instagramAssetUrl(profile?.photo) };
    }));
    return json({ profiles, partial, before: rows.length > 8 ? batch.at(-1)?.id : null });
  }
  if (!await showInstagramAutomations(session)) return denied();
  const sql = getSql();
  const connection = instagramConnectionKey(credentials);
  const eligible = sql`comment_can_reply and comment_parent_id is null and state='observed'
    and direct_sent_at is null and automation_id is null and received_at between now()-interval '7 days' and now()
    and comment_delete_started_at is null and public_status is distinct from 'sending'`;
  const scope = sql`organization_id=${org} and connection_key=${connection} and kind='comment'
    and comment_deleted_at is null and post_id is not null`;
  if (data.action === "comments") {
    const rows = await sql`select id, coalesce(person_full_name,person_name) as name,person_username as username,
      person_photo_url as photo,left(text,300) as text,received_at as at,
      case when direct_sent_at is not null then 'sent' when received_at<now()-interval '7 days' then 'expired'
        when ${eligible} then 'available' else 'unavailable' end as status
      from instagram_automation_event where ${scope}
        and strpos(lower(concat_ws(' ',person_name,person_full_name,person_username)),lower(${data.search.replace(/^@/,"")}))>0
      order by received_at desc,id desc limit 11 offset ${data.offset}`;
    return json({ comments: rows.slice(0,10).map(r => ({ ...r, photo: instagramAssetUrl(r.photo) })), more: rows.length > 10 });
  }

  // A reserva atômica também impede que uma automação dispare para o mesmo comentário.
  const [comment] = await sql`update instagram_automation_event set state='processing',started_at=now()
    where id=${data.id}::uuid and ${scope} and ${eligible} returning post_id,external_id`;
  if (!comment) return apiError(409, "unavailable", "Esta resposta privada já foi usada ou não está disponível.");
  try {
    await replyToInstagramComment({ credentials, commentId: comment.external_id, postId: comment.post_id, text: data.text, private: true });
    await sql`update instagram_automation_event set state='completed',direct_sent_at=now()
      where id=${data.id}::uuid and ${scope}`;
    return json({ ok: true });
  } catch {
    await sql`update instagram_automation_event set state='failed',detail='Resposta privada sem confirmação. Confira o Direct.'
      where id=${data.id}::uuid and ${scope} and direct_sent_at is null`;
    return apiError(502, "private", "O Instagram não confirmou o envio. Confira o Direct antes de tentar novamente.");
  }
});
