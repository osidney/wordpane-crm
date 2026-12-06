import { randomUUID } from "node:crypto";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { mentionIds, mentionKind } from "@/lib/mentions";
import { mentionCandidates, mentionTarget, MentionError, requireMentionRecipients, writePgMentions } from "@/server/mentions";
import { mismoOrigen } from "@/server/oauth/puerta";

const recordInput = z.object({ kind:mentionKind, record:z.string().min(1).max(200) });
const commentInput = recordInput.extend({kind:z.enum(["prospect","proposal"]),body:z.string().trim().min(1).max(4000),mentions:mentionIds});
const privateHeaders = {"Cache-Control":"private, no-store"};

export const GET = withAuth(async (session,request:Request) => {
  const url = new URL(request.url);
  const target = recordInput.safeParse(Object.fromEntries(url.searchParams));
  if (!target.success) return apiError(422,"mention","Registro inválido.");
  const {kind,record} = target.data;
  try {
    if (url.searchParams.get("view")==="people") {
      const people=await mentionCandidates(session,kind,record,undefined,(url.searchParams.get("q") ?? "").trim().slice(0,120));
      return Response.json({people},{headers:privateHeaders});
    }
    if ((kind!=="prospect" && kind!=="proposal") || !await mentionTarget(session,kind,record))
      return apiError(404,"mention","Registro indisponível.");
    const note = url.searchParams.get("nota") ?? "";
    const notes = await getSql()`select c.id,c.body,c.created_at as "createdAt",coalesce(u.name,'Equipe') as author
      from crm_internal_comment c left join "user" u on u.id=c.author_id
      where c.organization_id=${session.organizationId} and c.kind=${kind} and c.record_id=${record}
      order by (c.id::text=${note}) desc,c.created_at desc,c.id limit 50`;
    return Response.json({notes,canWrite:canUseModule(session,kind === "prospect" ? "prospecting" : "proposals",true)},{headers:privateHeaders});
  } catch (error) {
    if (error instanceof MentionError) return apiError(error.status,"mention",error.message);
    throw error;
  }
});

export const POST = withAuth(async (session,request:Request) => {
  if (!mismoOrigen(request)) return apiError(403,"origin","Origem não autorizada.");
  const form=await parseBody(request,commentInput);
  if (!form.ok) return form.response;
  const {kind,record,body,mentions}=form.data;
  try {
    if (!await mentionTarget(session,kind,record,true)) return apiError(404,"mention","Registro indisponível.");
    const people=await requireMentionRecipients(session,kind,record,mentions);
    const id=randomUUID();
    await getSql().begin(async tx=>{
      await tx`insert into crm_internal_comment(id,organization_id,kind,record_id,author_id,body)
        values(${id},${session.organizationId},${kind},${record},${session.userId},${body})`;
      await writePgMentions(tx,session,{kind,record,note:id},people);
    });
    return Response.json({id},{status:201});
  } catch (error) {
    if (error instanceof MentionError) return apiError(error.status,"mention",error.message);
    throw error;
  }
});
