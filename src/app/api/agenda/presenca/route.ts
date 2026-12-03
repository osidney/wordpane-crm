import { agendaEnabled } from "@/server/agenda/flag";
import { attendanceRequest,recordAttendance } from "@/server/agenda/attendance";
import { mismoOrigen } from "@/server/oauth/puerta";
export const dynamic="force-dynamic";
function page(message:string,button?:string,status=200) {
  return new Response(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reunião · WordPane</title><style>body{font:1rem system-ui;background:#edf3ef;color:#18271d}main{max-width:26rem;margin:15vh auto;background:white;padding:2rem;border-radius:1rem}button{background:#086d43;color:white;border:0;padding:.75rem 1rem;border-radius:.5rem;cursor:pointer}</style><main><h1>Reunião</h1><p>${message}</p>${button?`<form method="post"><button>${button}</button></form>`:""}</main></html>`,{status,headers:{"Content-Type":"text/html;charset=utf-8","Cache-Control":"no-store","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"}});
}
export function GET(req:Request) {
  const data=agendaEnabled() && attendanceRequest(new URL(req.url).searchParams);
  if(!data)return page("Este link de reunião é inválido ou já expirou.",undefined,410);
  return data.action==="confirmar"?page("Deseja confirmar sua participação?","Confirmar presença"):page("Ao cancelar, o horário será liberado na agenda.","Cancelar reunião");
}
export async function POST(req:Request) {
  const data=agendaEnabled() && attendanceRequest(new URL(req.url).searchParams);
  if(!data || !mismoOrigen(req))return page("Não foi possível validar a solicitação.",undefined,403);
  if(!await recordAttendance(data.id,data.time,data.action))return page("Este horário já foi cancelado, alterado ou encerrado.",undefined,409);
  return page(data.action==="confirmar"?"Sua presença está confirmada.":"Reunião cancelada. O horário foi liberado.");
}
