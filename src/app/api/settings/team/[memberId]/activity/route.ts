import {deviceName} from "@/lib/app-installation";
import { z } from "zod";
import { apiError, withAuth, parseBody } from "@/lib/api";
import { getSql } from "@/lib/db";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { mismoOrigen } from "@/server/oauth/puerta";

type Context = { params: Promise<{ memberId: string }> };
const denied = () =>
  apiError(403, "permission", "Apenas o proprietário pode gerenciar sessões.");
const missing = () =>
  apiError(404, "not_found", "Membro ou sessão indisponível.");
export const GET = withAuth(async (s, req: Request, ctx: Context) => {
  if (s.role !== "owner") return denied();
  const { memberId } = await ctx.params;
  const db = getSql();
  const org = s.organizationId;
  const current = await leerSesion(req.headers);
  if (!current || current.user.id !== s.userId) return denied();
  const [member] =
    await db`select user_id from member where organization_id=${org} and id=${memberId}`;
  if (!member) return missing();
  const sessions =
    await db`select id,created_at as started,id=${current.session.id} as current,
 user_agent
 from session where active_organization_id=${org} and user_id=${member.user_id} and expires_at>now()
 order by created_at desc`;
  const events =
    await db`select action,created_at as at from crm_settings_activity where organization_id=${org} and actor=${member.user_id} order by id desc limit 8`;
  return Response.json(
    { sessions:sessions.map(({id,current,started,user_agent})=>({id,current,started,device:deviceName(user_agent)})), events },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const DELETE = withAuth(async (s, req: Request, ctx: Context) => {
  if (s.role !== "owner" || !mismoOrigen(req)) return denied();
  const input = await parseBody(
    req,
    z.object({ id: z.string().min(1).max(256) }).strict(),
  );
  if (!input.ok) return input.response;
  const current = await leerSesion(req.headers);
  if (
    !current ||
    current.user.id !== s.userId ||
    input.data.id === current.session.id
  )
    return denied();
  const { memberId } = await ctx.params;
  const removed =
    await getSql()`delete from session x using member m where x.id=${input.data.id} and m.organization_id=${s.organizationId} and m.id=${memberId} and x.user_id=m.user_id and x.active_organization_id=m.organization_id and x.expires_at>now() returning x.id`;
  return removed.length ? Response.json({ ok: true }) : missing();
});
