import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { instagramRuleSchema } from "@/lib/instagram-automations";
import { mismoOrigen } from "@/server/oauth/puerta";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { getInstagramCredentialsByOrg } from "@/server/instagram/credentials";
import { canManageInstagramAutomations, instagramAutomationsEnabled, instagramConnectionKey, validInstagramStages, type InstagramRule } from "@/server/instagram/automation-store";
import { listInstagramPosts, replyToInstagramComment, subscribeInstagramComments } from "@/server/instagram/send";
import { ensureWebhookForOrg } from "@/server/zernio/conexiones";

export const dynamic = "force-dynamic";
const action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), id: z.uuid().optional(), rule: instagramRuleSchema, connection: z.string().max(300) }),
  z.object({ action: z.literal("toggle"), id: z.uuid(), enabled: z.boolean() }),
  z.object({ action: z.literal("reply"), id: z.uuid(), text: z.string().trim().min(1).refine(value => Buffer.byteLength(value) <= 1000) }),
  z.object({ action: z.literal("sync") }),
]);
const denied = () => apiError(403, "permission", "Seu perfil não pode gerenciar automações do Instagram.");
const offline = () => apiError(409, "connection", "Conecte uma conta do Instagram em Configurações → Instagram.");
const missing = () => apiError(404, "not_found", "Registro indisponível.");

export const GET = withAuth(async session => {
  if (!canManageInstagramAutomations(session)) return denied();
  if (!await instagramAutomationsEnabled(session.organizationId)) return missing();
  const credentials = await getInstagramCredentialsByOrg(session.organizationId);
  if (!credentials || credentials.status !== "connected") return offline();
  try {
    return Response.json({ posts: await listInstagramPosts(credentials) }, { headers: { "Cache-Control": "no-store" } });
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
    if (!await validInstagramStages(org, data.rule)) return apiError(422, "pipeline", "Selecione etapas abertas do funil e uma etapa de resposta diferente da etapa de entrada.");
    const [row] = data.id
      ? await sql`update instagram_automation set name=${data.rule.name},post_id=${data.rule.postId},
          settings=${JSON.stringify(data.rule)}::text::jsonb,active_since=null,updated_at=now()
          where organization_id=${org} and connection_key=${connection} and id=${data.id}::uuid returning id`
      : await sql`insert into instagram_automation (organization_id,connection_key,name,post_id,settings)
          values(${org},${connection},${data.rule.name},${data.rule.postId},${JSON.stringify(data.rule)}::text::jsonb) returning id`;
    return row ? Response.json({ id: row.id }) : missing();
  }
  if (data.action === "toggle") {
    const [rule] = await sql<InstagramRule[]>`select id,settings from instagram_automation
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection}`;
    if (!rule) return missing();
    if (!await validInstagramStages(org, rule.settings)) return apiError(422, "pipeline", "Confira as etapas do funil antes de ativar.");
    const failure = await sync();
    if (failure) return failure;
    const [updated] = await sql`update instagram_automation set active_since=coalesce(active_since,now()),updated_at=now()
      where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection} and settings=${JSON.stringify(rule.settings)}::text::jsonb
        and exists(select 1 from settings_module where organization_id=${org} and module='instagram_automations') returning id`;
    return updated ? Response.json({ ok: true }) : apiError(409, "conflict", "A regra mudou. Atualize a página e tente novamente.");
  }

  const [comment] = await sql<{ post_id: string; external_id: string }[]>`update instagram_automation_event set public_status='sending'
    where id=${data.id}::uuid and organization_id=${org} and connection_key=${connection} and kind='comment'
      and post_id is not null and state<>'processing' and (public_status is null or public_status='failed') returning post_id,external_id`;
  if (!comment) return apiError(409, "reply", "Este comentário já foi respondido ou está com uma resposta em andamento.");
  try {
    await replyToInstagramComment({ credentials, postId: comment.post_id, commentId: comment.external_id, private: false, text: data.text });
    await sql`update instagram_automation_event set public_status='sent',public_reply_text=${data.text} where id=${data.id}::uuid and organization_id=${org}`;
    return Response.json({ ok: true });
  } catch (error) {
    const status = (error as { status?: number } | null)?.status ?? 0;
    const definitive = status >= 400 && status < 500;
    await sql`update instagram_automation_event set public_status=${definitive ? "failed" : "uncertain"}
      where id=${data.id}::uuid and organization_id=${org}`;
    return apiError(502, "reply", definitive ? "O provedor recusou a resposta ao comentário." : "O envio não foi confirmado. Confira no Instagram.");
  }
});
