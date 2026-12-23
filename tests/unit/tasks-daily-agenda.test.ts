import { expect,it,vi,afterEach } from "vitest";
import {GET} from "@/app/api/tasks/daily-agenda/route";

const mock=vi.hoisted(()=>({allow:true,entries:vi.fn(),session:{organizationId:"org",userId:"person"}}));
vi.mock("@/server/tasks/http",()=>({taskRoute:(f:(s:unknown)=>Promise<Response>)=>()=>f(mock.session)}));
vi.mock("@/lib/auth/crm-access",()=>({canUseModule:(_:unknown,k:string)=>k==="tasks"||mock.allow}));
vi.mock("@/lib/api",()=>({apiError:(status:number)=>new Response(null,{status})}));
vi.mock("@/server/agenda/flag",()=>({agendaEnabled:()=>true}));
vi.mock("@/server/agenda/settings",()=>({getSettings:async()=>({timezone:"America/Sao_Paulo"})}));
vi.mock("@/server/agenda/module-events",()=>({agendaModuleKinds:async()=>new Set(["social"])}));
vi.mock("@/server/agenda/events",()=>({agendaEntries:mock.entries}));

afterEach(()=>{vi.useRealTimers();mock.allow=true;mock.entries.mockReset()});
it("não consulta compromissos quando o usuário não tem acesso à agenda",async()=>{
  mock.allow=false;
  const response=await GET(new Request("http://localhost/api/tasks/daily-agenda"));
  expect(response.status).toBe(403);
  expect(mock.entries).not.toHaveBeenCalled();
});
it("respeita a data local, evita duplicar tarefas e inclui publicações sem expor o evento inteiro",async()=>{
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T01:00:00Z"));
  const event={id:"1",day:"2026-12-22",time:"23:00",kind:"social",name:"Publicar",status:"Pendente",description:"Interna"};
  mock.entries.mockResolvedValue([{...event,kind:"task"},event,{...event,day:"2026-12-23"}]);
  const response=await GET(new Request("http://localhost/api/tasks/daily-agenda"));
  expect(mock.entries).toHaveBeenCalledWith("org","2026-12-22","2026-12-22","America/Sao_Paulo","all",undefined,mock.session,new Set(["social"]));
  expect(await response.json()).toEqual({items:[{title:"Publicar",status:"Pendente",time:"23:00",href:"/agenda?vista=dia&data=2026-12-22#social-1"}]});
});
