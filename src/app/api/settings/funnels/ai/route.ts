import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { funnelAiSchema } from "@/lib/funnel-ai";
import { updateFunnelAi } from "@/server/funnels/ai";
import { mismoOrigen } from "@/server/oauth/puerta";

const input = z.object({ id: z.string().min(1).max(150), config: funnelAiSchema });
export const PUT = withAuth(async (session,request: Request)=>{
  if (!canConfigure(session.role) || !mismoOrigen(request)) return apiError(403,"denied","Apenas administradores podem configurar a IA dos funis.");
  const form = await parseBody(request,input);
  if (!form.ok) return form.response;
  const result = await updateFunnelAi(session.organizationId, form.data.id,form.data.config);
  if (result === "missing") return apiError(404,"funnel_missing","Funil não encontrado.");
  if (result === "stage") return apiError(422,"stage","Selecione etapas abertas deste funil.");
  return Response.json({ok:true});
});
