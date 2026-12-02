import { apiError, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { POST as simulate } from "@/server/http/agent-simulate";
export const maxDuration=300;
export const POST=withAuth((session,req:Request)=>canConfigure(session.role)?simulate(session,req):
  Promise.resolve(apiError(403,"forbidden","Somente administradores podem testar o agente.")));
