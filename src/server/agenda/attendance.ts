import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
import { getSql } from "@/lib/db";
import { publish } from "@/server/events/bus";

type Choice = "confirmar" | "cancelar";
function signature(id:string, time:string, action:Choice) {
  return createHmac("sha256",getEnv().ENCRYPTION_KEY).update(JSON.stringify(["meeting-rsvp",id,time,action])).digest("base64url");
}
export function attendanceUrl(id:string,start:Date,action:Choice) {
  const url=new URL("/api/agenda/presenca",getEnv().APP_BASE_URL);
  const time=start.toISOString();
  url.search=new URLSearchParams({id,time,action,k:signature(id,time,action)}).toString();
  return url.href;
}
export function attendanceRequest(params:URLSearchParams) {
  const id=params.get("id"),time=params.get("time"),action=params.get("action"),k=params.get("k");
  if(!id || !time || !(Date.parse(time)>Date.now()) || (action!=="confirmar" && action!=="cancelar") || !k) return null;
  const a=Buffer.from(signature(id,time,action)), b=Buffer.from(k);
  return a.length===b.length && timingSafeEqual(a,b) ? {id,time,action} : null;
}
export async function recordAttendance(id:string,time:string,action:string) {
  const sql=getSql();
  const cancel=action==="cancelar";
  const [row]=await sql`update booking set attendance=${cancel?"cancelled":"confirmed"},
    status=case when ${cancel} then 'cancelada' else status end,
    calendar_delete_due=case when ${cancel} and external_ref is not null then now() else calendar_delete_due end,
    updated_at=now() where id=${id} and scheduled_at=${time}::timestamptz and scheduled_at>now() and status='agendada'
    returning organization_id`;
  if(row) publish(row.organization_id,{type:"booking.updated",data:{bookingId:id}});
  return Boolean(row);
}
