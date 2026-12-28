import {expect,vi,it} from "vitest";
import { moduleEntries } from "@/server/agenda/module-events";
import { proposalActivity, proposalNotices } from "@/server/proposals/activity";
import type {SessionContext} from "@/lib/auth/session";

const {query,enabled,allowed}=vi.hoisted(()=>({query:vi.fn(),enabled:vi.fn(),allowed:vi.fn()}));
vi.mock("@/lib/db",()=>({getSql:()=>query}));
vi.mock("@/server/legal/service",()=>({legalAgendaRows:vi.fn()}));
vi.mock("@/server/proposals/access",()=>({proposalsEnabled:enabled}));
vi.mock("@/lib/auth/crm-access", async original => ({
  ...await original<typeof import("@/lib/auth/crm-access")>(),
  canUseModule: allowed,
}));
vi.mock("@/server/proposals/service",()=>({ProposalError:Error}));

it("agenda separa retorno da validade e aponta os dois para a mesma proposta",async()=>{
  const proposal={id:"p1",name:"Oficina",title:"Contrato",day:"2026-12-30"};
  // O construtor de SQL também recebe os fragmentos opcionais dos filtros.
  query.mockImplementation((parts:TemplateStringsArray)=>parts.join("").includes("from crm_proposal p")
    ? [proposal,{...proposal,day:"2026-12-28",follow:true}] : {});
  const items=await moduleEntries({org:"org",from:"2026-12-25",to:"2026-12-31",
    start:new Date("2026-12-25"),end:new Date("2026-12-31"),timezone:"America/Sao_Paulo",filter:"proposal",kinds:new Set(["proposal"])});
  expect(items).toMatchObject([{id:"p1",recordHref:"/propostas?id=p1"},{id:"p1-retorno",name:"Retorno · Contrato",recordHref:"/propostas?id=p1"}]);
});

it("o painel de negócios conserva só cotações de Agro com acesso e o destino em Propostas",async()=>{
  const base={name:"Oficina",title:"Orçamento",day:"2027-01-02",follow:false};
  const viewer={organizationId:"org",userId:"m",role:"owner"} as SessionContext;
  query.mockImplementation((parts:TemplateStringsArray)=>parts.join("").includes("from crm_proposal p")
    ? [{...base,id:"geral",agro:false},{...base,id:"rural",agro:true}] : {});
  allowed.mockReturnValue(true);
  const items=await moduleEntries({org:"org",from:"2027-01-01",to:"2027-01-03",viewer,
    start:new Date("2027-01-01"),end:new Date("2027-01-04"),timezone:"America/Sao_Paulo",filter:"business",kinds:new Set(["proposal"])});
  expect(items).toMatchObject([{id:"rural",businessModule:"agro",recordHref:"/propostas?id=rural"}]);
  query.mockReset();
  allowed.mockReset();
});

it("não carrega revisões se a proposta não pertencer à organização",async()=>{
  query.mockResolvedValueOnce([]);
  await expect(proposalActivity("B","A")).rejects.toThrow("Proposta não encontrada");
  expect(query).toHaveBeenLastCalledWith(expect.anything(),"B","A");
});

it("avisos exigem módulo e usuário habilitados e são pessoais",async()=>{
  const s={organizationId:"a",userId:"b"} as SessionContext;
  query.mockClear();
  allowed.mockReturnValueOnce(false).mockReturnValue(true);
  enabled.mockResolvedValueOnce(false).mockResolvedValue(true);
  expect(await proposalNotices(s)).toEqual([]);
  expect(await proposalNotices(s)).toEqual([]);
  expect(query).not.toHaveBeenCalled();
  query.mockResolvedValueOnce([]);
  await proposalNotices(s);
  expect(query).toHaveBeenCalledWith(expect.anything(),"a","b");
});
