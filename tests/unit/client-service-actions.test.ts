import { beforeEach,describe,expect,it,vi } from "vitest";
import { updateService } from "@/app/(app)/contatos/servicos/actions";

const mock=vi.hoisted(()=>({
  edit:true,share:true,contracts:true,
  rows:[] as unknown[][],
  publish:vi.fn(), refresh:vi.fn(),
  sql:vi.fn(),
}));
vi.mock("next/cache",()=>({revalidatePath:mock.refresh}));
vi.mock("@/server/events/bus",()=>({publish:mock.publish}));
vi.mock("@/lib/auth/session",()=>({getSessionOrNull:async()=>({organizationId:"empresa",userId:"pessoa"})}));
vi.mock("@/server/client-services",()=>({serviceAccess:async()=>mock}));
vi.mock("@/lib/db",()=>({getSql:()=>({begin:(work:(tx:unknown)=>unknown)=>work(mock.sql)})}));
const deal={public_name:"Site",portal_shared:false,service_state:"active"};
function run(fields:Record<string,string>){
  const form = new FormData();
  Object.entries(fields).forEach(([k,v])=>form.set(k,v));
  return updateService("cliente","negocio","",form);
}
beforeEach(()=>{
  vi.clearAllMocks();
  mock.edit=mock.share=mock.contracts=true;
  mock.rows=[[deal],[],[]];
  mock.sql.mockImplementation(async()=>mock.rows.shift()??[]);
});
describe("Operação de serviços contratados",()=>{
  it("sem escrita não altera o serviço",async()=>{
    mock.edit=false;
    expect(await run({op:"state",state:"ended",from:"active"})).toContain("permissão");
    expect(mock.sql).not.toHaveBeenCalled();
  });
  it.each([["sem permissão",false,"Site"],["nome antigo",true,"Outro"]])("bloqueia compartilhamento com %s",async(_,share,publicName)=>{
    mock.share=share;
    await run({op:"share",from:"off",publicName});
    expect(mock.sql).toHaveBeenCalledTimes(1);
    expect(mock.publish).not.toHaveBeenCalled();
  });
  it("não sobrescreve alterações de outra pessoa",async()=>{
    await run({op:"state",state:"ended",from:"paused"});
    expect(mock.sql).toHaveBeenCalledTimes(1);
    expect(mock.publish).not.toHaveBeenCalled();
  });
  it("conserva os contratos quando o vínculo não está disponível",async()=>{
    await run({op:"link",contract:"de-outro-cliente"});
    expect(mock.sql).toHaveBeenCalledTimes(2);
    expect(mock.publish).not.toHaveBeenCalled();
  });
  it("confere o negócio ganho, grava a situação e registra uma nota sem emitir cobrança",async()=>{
    expect(await run({op:"state",state:"paused",from:"active"})).toBe("Alteração salva.");
    expect(mock.sql.mock.calls[0]?.[0].join(" ")).toContain("s.kind='won'");
    expect(mock.sql.mock.calls[0]?.slice(1)).toEqual(["empresa","cliente","negocio"]);
    expect(mock.sql.mock.calls[1]?.[0].join(" ")).toContain("update lead set service_state=");
    expect(mock.sql.mock.calls[2]?.[0].join(" ")).toContain("insert into lead_activity");
    expect(mock.publish).toHaveBeenCalledTimes(1);
  });
});
