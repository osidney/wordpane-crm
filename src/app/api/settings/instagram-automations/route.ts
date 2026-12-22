import { MetaApiError } from "@/lib/meta/client";
import { checkRateLimit } from "@/lib/rate-limit";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { instagramRuleSchema } from "@/lib/instagram-automations";
import { mismoOrigen } from "@/server/oauth/puerta";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { canManageInstagramAutomations, instagramAutomationsEnabled, instagramConnectionKey, validInstagramStages, type InstagramRule } from "@/server/instagram/automation-store";
import { deleteInstagramComment, getInstagramPublicationPreview, listInstagramMedia, replyToInstagramComment, subscribeInstagramComments } from "@/server/instagram/send";
import { draftInstagramReply, instagramPublicationMode, instagramPublicationPolicy, syncInstagramPostComments } from "@/server/instagram/publications";
import { ensureWebhookForOrg } from "@/server/zernio/conexiones";

export const dynamic = "force-dynamic";
const mediaId = z.string().regex(/^\d{1,40}$/u);
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), expectedUpdatedAt: z.string().max(64).optional(), id: z.uuid().optional(), publish: z.boolean().optional(), rule: instagramRuleSchema, connection: z.string().max(300) }),
  z.object({ action: z.literal("toggle"), id: z.uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal("reply"), id: z.uuid(), text: z.string().trim().min(1).refine(value => Buffer.byteLength(value) <= 1000) }),
  z.object({ action: z.literal("sync") }),
  z.object({ action: z.literal("import"), post: mediaId, cursor: z.string().min(1).max(2500).optional() }),
  z.object({ action: z.literal("policy"), post: z.union([mediaId, z.literal("mentions")]), mode: instagramPublicationMode, guidance: z.string().trim().max(1600) }),
  z.object({ action: z.literal("draft"), id: z.uuid() }),
  z.object({ action: z.literal("delete"), id: z.uuid(), releaseNext: z.boolean().optional() }),
  z.object({ action: z.literal("archive_comment"), id: z.uuid() }),
  z.object({ action: z.literal("reset"), id: z.uuid() }),
]);
const denied = () => apiError(403, "permission", "Seu perfil não pode gerenciar automações do Instagram.");
const offline = () => apiError(409, "connection", "Conecte uma conta do Instagram em Configurações → Instagram.");
const missing = () => apiError(404, "not_found", "Registro indisponível.");

export const GET = withAuth(async (session, request: Request) => {
  if (!canManageInstagramAutomations(session)) return denied();
  if (!await instagramAutomationsEnabled(session.organizationId)) return missing();
  const credentials = await getInstagramCredentialsByOrg(session.organizationId);
  if (!credentials || credentials.status !== "connected") return offline();
  try {
    const params = new URL(request.url).searchParams;
    const cursor = params.get("cursor");
    if (cursor && cursor.length > 2500) return missing();
    const scope = params.get("tipo");
    const selected = params.get("post");
    if (selected) {
      if (!mediaId.safeParse(selected).success) return missing();
      return Response.json({ post: await getInstagramPublicationPreview(credentials, selected) }, { headers: { "Cache-Control": "no-store" } });
    }
    const media = await listInstagramMedia(credentials, scope === "stories", cursor ?? undefined);
    if (scope !== "stories" && media.posts.length && params.get("contagens")==="1") {
      const counts = await getSql()<{post_id:string;total:number}[]>`
        select post_id,count(*)::int total from instagram_automation_event
        where organization_id=${session.organizationId} and connection_key=${instagramConnectionKey(credentials)}
        and kind='comment' and comment_deleted_at is null and post_id=any(${media.posts.map(p=>p.id)}::text[]) group by post_id`;
      const byPost = new Map(counts.map(c=>[c.post_id,c.total]));
      return Response.json({...media,posts:media.posts.map(p=>({...p,commentCount:byPost.get(p.id)??0}))},{headers:{"Cache-Control":"no-store"}});
    }
    return Response.json(media, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return apiError(502, "posts", "Não foi possível carregar as publicações. Confira o acesso da conta ou informe o ID da publicação.");
  }
});

export const POST = withAuth(async (session, request: Request) => {
  if (!canManageInstagramAutomations(session) || !mismoOrigen(request)) return denied();
  const org = session.organizationId;
  if (!await instagramAutomationsEnabled(org)) return missing();
  const parsed = await parseBody(request, action);
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;
  const sql = getSql();
  if (data.action === "toggle" && !data.enabled) {
    const [row] = await sql`update instagram_automation set active_since=null,updated_at=now()
      where id=${data.id}::uuid and organization_id=${org} returning id`;
    return row ? Response.json({ ok: true }) : missing();
  }
  const credentials = await getInstagramCredentialsByOrg(org);
  if (!(await enabledChannelsForOrg(org)).has("instagram") || !credentials || credentials.status !== "connected") return offline();
  const connection = instagramConnectionKey(credentials);

  async function sync() {
    if (!credentials) return offline();
    if (credentials.source === "meta") {
      if (!getEnv().META_APP_SECRET) return apiError(409, "meta_signature", "Configure o segredo do aplicativo Meta para validar os webhooks.");
      try {
        await subscribeInstagramComments(credentials);
        return null;
      } catch {
        return apiError(422, "meta_permissions", "A Meta recusou a inscrição. Confira a assinatura do campo comments e as permissões de comentários e mensagens.");
      }
    }
    const result = await ensureWebhookForOrg(org);
    return result.ok ? null : apiError(422, "zernio_webhook", result.message);
  }

  if (data.action === "sync") {
    return await sync() ?? Response.json({ ok: true });
  }
  if (data.action === "save") {
    if (data.connection !== connection) return offline();
    if (!await validInstagramStages(org, data.rule)) return apiError(422, "pipeline", "Confira as etapas abertas, o agente e os arquivos da sequência.");
    if (data.publish) {
      const failure = await sync();
      if (failure) return failure;
    }
    const activeSince = data.publish ? sql`now()` : sql`null`;
    const ruleSettings = JSON.stringify(data.rule);
    const [row] = data.id
      ? await sql`update instagram_automation set name=${data.rule.name},post_id=${data.rule.postId},
          settings=${ruleSettings}::text::jsonb,active_since=${activeSince},updated_at=now()
          where organization_id=${org} and connection_key=${connection} and id=${data.id}::uuid
          and (${data.expectedUpdatedAt??null}::text is null or updated_at::text=${data.expectedUpdatedAt??null}::text)
          and exists(select 1 from settings_module where organization_id=${org} and module='instagram_automations')
          returning id`
      : await sql`insert into instagram_automation (organization_id,connection_key,name,post_id,settings,active_since)
          select ${org},${connection},${data.rule.name},${data.rule.postId},${ruleSettings}::text::jsonb,${activeSince}
          where exists(select 1 from settings_module where organization_id=${org} and module='instagram_automations')
          returning id`;
    return row ? Response.json({ id: row.id, active: !!data.publish }) : data.expectedUpdatedAt ? apiError(409,"conflict","A regra foi alterada. Recarregue a página e confira as publicações antes de salvar.") : missing();
  }
  if (data.action === "toggle") {
    const [rule] = await sql<InstagramRule[]>`select id,settings from instagram_automation
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection}`;
    if (!rule) return missing();
    if (!await validInstagramStages(org, rule.settings)) return apiError(422, "pipeline", "Confira as etapas, o agente e os arquivos antes de ativar.");
    const failure = await sync();
    if (failure) return failure;
    const [updated] = await sql`update instagram_automation set active_since=coalesce(active_since,now()),updated_at=now()
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection} and settings=${JSON.stringify(rule.settings)}::text::jsonb
        and exists(select 1 from settings_module where organization_id=${org} and module='instagram_automations') returning id`;
    return updated ? Response.json({ ok: true }) : apiError(409, "conflict", "A regra mudou. Atualize a página e tente novamente.");
  }

  if (data.action === "import") {
    try { return Response.json(await syncInstagramPostComments(credentials, data.post, data.cursor)); }
    catch { return apiError(502, "comments", "Não foi possível carregar os comentários desta publicação."); }
  }
  if (data.action === "policy") {
    await sql`insert into instagram_publication_policy(organization_id,connection_key,post_id,mode,guidance)
      values(${org},${connection},${data.post},${data.mode},${data.guidance})
      on conflict(organization_id,connection_key,post_id) do update
      set mode=excluded.mode,guidance=excluded.guidance,updated_at=now()`;
    return Response.json({ ok: true });
  }
  if (data.action === "archive_comment") {
    // A local tombstone also prevents an import or webhook retry from restoring the row.
    const [archived] = await sql`update instagram_automation_event
      set comment_deleted_at=coalesce(comment_deleted_at,now()),comment_delete_started_at=null
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection}
        and kind='comment' and state<>'processing' and public_status is distinct from 'sending'
        and (comment_delete_started_at is null or comment_delete_started_at < now()-interval '2 minutes')
      returning id`;
    return archived ? Response.json({ ok: true }) :
      apiError(409, "processing", "Este comentário está indisponível ou tem uma ação em andamento.");
  }

  if (data.action === "draft" || data.action === "delete" || data.action === "reset") {
    const [event] = await sql<{post_id:string;external_id:string;text:string;automation_id:string|null;person_id:string;received_at:Date|string}[]>`
      select post_id,external_id,text,automation_id,person_id,received_at from instagram_automation_event
      where organization_id=${org} and connection_key=${connection} and id=${data.id}::uuid
        and kind='comment' and post_id is not null and (${data.action}='reset' or comment_deleted_at is null)`;
    if (!event) return missing();
    if (data.action === "draft") {
      const limit = checkRateLimit(`ig-draft:${org}:${session.userId}`, { windowMs: 60_000, max: 6 });
      if (!limit.allowed) return apiError(429, "rate", "Aguarde antes de gerar outra sugestão.");
      const policy = await instagramPublicationPolicy(credentials, event.post_id);
      const draft = await draftInstagramReply(org, policy?.guidance ?? "", event.text);
      return draft ? Response.json({ draft }) : apiError(422, "draft", "A IA não conseguiu sugerir uma resposta. Revise a configuração ou responda manualmente.");
    }
    const releaseNext = async () => {
      if (!event.automation_id) return false;
      return sql.begin(async tx => {
        await tx`select pg_advisory_xact_lock(hashtextextended(${org+":"+event.automation_id+":"+event.person_id},0))`;
        const changed = await tx`update instagram_automation_event set repeat_reset_at=now()
          where organization_id=${org} and connection_key=${connection} and automation_id=${event.automation_id}::uuid
            and person_id=${event.person_id} and kind='comment' and state in ('completed','failed') returning id`;
        return changed.length > 0;
      });
    };
    if (data.action === "reset") return await releaseNext() ? Response.json({ ok: true }) : missing();
    const [reserved] = await sql`update instagram_automation_event set comment_delete_started_at=now()
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection}
        and state<>'processing' and public_status is distinct from 'sending' and comment_deleted_at is null
        and (comment_delete_started_at is null or comment_delete_started_at < now()-interval '2 minutes') returning id`;
    if (!reserved) {
      return apiError(409, "processing", "Aguarde a resposta em andamento antes de excluir.");
    }
    try {
      await deleteInstagramComment(credentials, event.post_id, event.external_id, event.received_at);
    } catch (error) {
      await sql`update instagram_automation_event set comment_delete_started_at=null
        where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection}`;
      if (error instanceof MetaApiError) {
        if (error.isAuthError) {
          return apiError(502, "delete", "A credencial do Instagram foi recusada. Confira a conexão e tente novamente.");
        }
        if (error.status === 403 || error.code === 10 || error.code === 200) {
          return apiError(502, "delete", "A conta conectada precisa de permissão para moderar comentários desta publicação.");
        }
        if (error.status === 429) {
          return apiError(502, "delete", "O Instagram limitou temporariamente as exclusões. Aguarde e tente novamente.");
        }
      }
      return apiError(502, "delete_unconfirmed", "O Instagram não confirmou a exclusão. Se o comentário já sumiu da publicação, você pode removê-lo da lista do CRM.");
    }
    await sql`update instagram_automation_event set comment_deleted_at=now(),comment_delete_started_at=null
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection}`;
    const released = data.releaseNext && await releaseNext();
    return Response.json({ ok: true, released: !!released });
  }

  const [comment] = await sql<{ post_id: string; external_id: string }[]>`update instagram_automation_event set public_status='sending'
    where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection} and kind='comment'
      and post_id is not null and comment_deleted_at is null and comment_can_reply
      and (comment_delete_started_at is null or comment_delete_started_at < now()-interval '2 minutes') and state<>'processing' and (public_status is null or public_status='failed') returning post_id,external_id`;
  if (!comment) return apiError(409, "reply", "Este comentário já foi respondido ou está com uma resposta em andamento.");
  try {
    await replyToInstagramComment({ credentials, postId: comment.post_id, commentId: comment.external_id, private: false, text: data.text });
    await sql`update instagram_automation_event set public_status='sent',public_replied_at=now(),public_reply_origin='instagram',public_reply_text=${data.text} where id=${data.id}::uuid and organization_id=${org}`;
    return Response.json({ ok: true });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status ?? 0;
    const definitive = status >= 400 && status < 500;
    await sql`update instagram_automation_event set public_status=${definitive ? "failed" : "uncertain"}
      where id=${data.id}::uuid and organization_id=${org}`;
    return apiError(502, "reply", definitive ? "O provedor recusou a resposta ao comentário." : "O envio não foi confirmado. Confira no Instagram.");
  }
});
