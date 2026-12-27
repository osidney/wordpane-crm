import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { mismoOrigen } from "@/server/oauth/puerta";
import { consultSupport, SupportFailure, supportWrite } from "@/server/platform-support";

const page = z.coerce.number().int().min(1).max(100000).default(1);
const query = z.union([
  z.strictObject({ summary: z.literal("1") }).transform(() => ({ action:"summary" as const })),
  z.strictObject({ ticket:z.uuid(), page }).transform(v => ({ action:"detail" as const, ...v })),
  z.strictObject({ status: z.enum(["open","waiting_customer"]).optional(), page }).transform(v => ({ action:"list" as const, ...v })),
]);
const respond = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "private, no-store" } });

async function run(session: SessionContext, command: z.infer<typeof query> | z.infer<typeof supportWrite>) {
  try {
    const data = await consultSupport(getSql(),getEnv().BETTER_AUTH_SECRET,session,command);
    return respond({ ...data, canReply: canUseModule(session,"inbox",true) });
  } catch (err) {
    const status = err instanceof SupportFailure ? err.status : 503;
    if (status === 401 || status === 403) {
      if (command.action === "summary") return respond({ active: false, open: 0, canReply: false });
      return apiError(403,"permission","Suporte indisponível nesta instalação ou para seu perfil.");
    }
    if (status === 404) return apiError(404,"closed","Este chamado foi encerrado ou está indisponível.");
    if (status === 409) return apiError(409,"conflict","Atualize o chamado antes de tentar novamente.");
    return apiError(503,"unavailable","Não foi possível consultar a Área de Clientes. Tente novamente.");
  }
}

export const GET = withAuth(async (s,req: Request) => {
  const input = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  return input.success ? run(s,input.data) : apiError(422,"query","Confira os filtros da fila.");
});
export const POST = withAuth(async (s,req: Request) => {
  if (!mismoOrigen(req)) return apiError(403,"origin","Solicitação inválida.");
  const input = await parseBody(req,supportWrite);
  return input.ok ? run(s,input.data) : input.response;
});
