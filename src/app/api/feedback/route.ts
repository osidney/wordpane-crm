import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { feedbackSettingsSchema } from "@/lib/support-feedback";
import { nativeVisibility } from "@/server/access/scope";
import { feedbackConnections, feedbackSettings } from "@/server/feedback/service";
import { feedbackTemplates } from "@/server/feedback/worker";
import { mismoOrigen } from "@/server/oauth/puerta";

const command = z.discriminatedUnion("action", [
  z.object({action:z.literal("settings"),config:feedbackSettingsSchema}),
  z.object({action:z.literal("review"),id:z.uuid(),resolution:z.string().trim().min(3).max(1000)}),
]);

export const POST = withAuth(async (session, request: Request) => {
  if (!mismoOrigen(request)) return apiError(403,"origin","Origem não autorizada.");
  const payload = await parseBody(request,command);
  if (!payload.ok) return payload.response;
  const org = session.organizationId;
  if (!canConfigure(session.role) || !await feedbackSettings(org))
    return apiError(404,"feedback","Avaliações indisponíveis.");
  const pg = getSql();
  if (payload.data.action === "settings") {
    if (!canUseModule(session,"settings",true)) return apiError(403,"feedback","Sem permissão para configurar avaliações.");
    const {config} = payload.data;
    if (config.automaticConnections.length) {
      const options = await feedbackConnections(org);
      if (config.automaticConnections.some(key=>!options.some(option=>option.id===key)))
        return apiError(422,"feedback","Confira as conexões selecionadas.");
    }
    if (config.templateId && !(await feedbackTemplates(org)).some(template => template.id === config.templateId))
      return apiError(422,"template","Selecione um modelo aprovado de utilidade com uma variável de texto para o link.");
    await pg`insert into support_feedback_settings(organization_id,config) values(${org},${JSON.stringify(config)}::text::jsonb)
      on conflict(organization_id) do update set config=excluded.config`;
  } else {
    if (!canUseModule(session,"results") || !canUseModule(session,"inbox",true))
      return apiError(403,"feedback","Sem permissão para acompanhar avaliações.");
    const {id,resolution} = payload.data;
    const [row] = await pg`update support_feedback f set reviewed_at=now(),reviewed_by=${session.userId},resolution=${resolution}
      from conversation c where c.id=f.conversation_id and c.organization_id=${org} ${nativeVisibility(pg,session,"c")}
        and f.id=${id} and f.organization_id=${org} and f.score<=2 and f.reviewed_at is null returning f.id`;
    if (!row) return apiError(404,"feedback","Avaliação indisponível ou já acompanhada.");
  }
  return Response.json({ok:true});
});
