import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { getSql } from "@/lib/db";
import { getAuth } from "@/lib/auth";
import { checkRateLimit, AUTH_RATE_LIMIT } from "@/lib/rate-limit";
import { mismoOrigen } from "@/server/oauth/puerta";

export const POST = withAuth(async (user, req: Request) => {
  if (!mismoOrigen(req) || user.role!=="owner") return apiError(403,"owner","Disponível apenas para o proprietário.");
  const body=await parseBody(req,z.object({action:z.enum(["approve","remove"]),id:z.string().uuid().optional(),password:z.string().min(1).max(128)}));
  if(!body.ok) return body.response;
  if(!checkRateLimit("access:"+user.userId,AUTH_RATE_LIMIT).allowed) return apiError(429,"limit","Aguarde alguns minutos.");
  try {
    await getAuth().api.verifyPassword({headers:req.headers,body:{password:body.data.password}});
  } catch {return apiError(403,"password","Confira a senha do CRM ou entre novamente.");}
  const sql=getSql();
  const headers={"Cache-Control":"no-store"};
  if(body.data.action==="remove"){
    await sql`insert into platform_access(org,owner,email)
      select m.organization_id,u.id,u.email from member m join "user" u on u.id=m.user_id
      where m.organization_id=${user.organizationId} and m.user_id=${user.userId} and m.role='owner'
      on conflict(org) do update set subject=null,origin=null,linked_at=null,
        ticket=null,ticket_until=null,pairing=null,pairing_until=null`;
    return Response.json({removed:true},{headers});
  }
  if(!body.data.id)return apiError(400,"request","Solicite novamente pelo painel.");
  const [row]=await sql`update platform_access p set subject=p.pairing::jsonb->>'subject',
    origin=p.pairing::jsonb->>'origin',linked_at=now(),pairing=null,pairing_until=null
    from member m join "user" u on u.id=m.user_id
    where p.org=${user.organizationId} and p.owner=${user.userId} and p.email=u.email
    and m.organization_id=p.org and m.user_id=p.owner and m.role='owner' and not m.team_invitation_pending
    and p.subject is null and p.pairing_until>now() and p.pairing::jsonb->>'id'=${body.data.id}
    returning p.origin`;
  if(!row)return apiError(409,"expired","Solicitação expirada ou alterada. Solicite novamente pelo painel.");
  return Response.json({origin:row.origin},{headers});
});
