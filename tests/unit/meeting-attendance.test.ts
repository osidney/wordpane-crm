import {expect,it,vi} from "vitest";
import {attendanceUrl,attendanceRequest} from "@/server/agenda/attendance";
import {meetingInvitation} from "@/lib/meeting-invite";
vi.mock("@/lib/env",()=>({getEnv:()=>({APP_BASE_URL:"https://crm.test",ENCRYPTION_KEY:"qa-key"})}));
it("rejeita a troca de ação, de horário e links vencidos",()=>{
  const start=new Date(Date.now()+600000);
  const params=new URL(attendanceUrl("reserva",start,"confirmar")).searchParams;
  expect(attendanceRequest(params)?.id).toBe("reserva");
  params.set("action","cancelar");expect(attendanceRequest(params)).toBeNull();
  params.set("action","confirmar");params.set("time",new Date(+start+1).toISOString());expect(attendanceRequest(params)).toBeNull();
  expect(attendanceRequest(new URL(attendanceUrl("x",new Date(0),"cancelar")).searchParams)).toBeNull();
});
it("usa o dia da agenda mesmo quando a data UTC já virou",()=>{
  const msg=meetingInvitation("Proposta","Ana",new Date("2026-12-04T01:30:00Z"),"America/Sao_Paulo",30);
  for(const part of ["Proposta","quinta-feira","3 de dezembro de 2026","22:30","30 min","Ana"])expect(msg).toContain(part);
});
