import {expect,vi,it} from "vitest";
import { moduleEntries } from "@/server/agenda/module-events";
import { proposalActivity, proposalNotices } from "@/server/proposals/activity";
import type {SessionContext} from "@/lib/auth/session";

const {query,enabled,allowed}=vi.hoisted(()=>({query:vi.fn(),enabled:vi.fn(),allowed:vi.fn()}));
vi.mock("@/lib/db",()=>({getSql:()=>query}));
vi.mock("@/server/legal/service",()=>({legalAgendaRows:vi.fn()}));
vi.mock("@/server/proposals/access",()=>({proposalsEnabled:enabled}));
vi.mock("@/lib/auth/crm-access",()=>({canUseModule:allowed}));
vi.mock("@/server/proposals/service",()=>({ProposalError:Error}));

it("agenda separa retorno da validade e aponta os dois para a mesma proposta",async()=>{
  const proposal={id:"p1",name:"Oficina",title:"Contrato",day:"2026-12-30"};
  query.mockReturnValueOnce({}).mockResolvedValueOnce([proposal,{...proposal,day:"2026-12-28",follow:true}]);
  const items=await moduleEntries({org:"org",from:"2026-12-25",to:"2026-12-31",
    start:new Date("2026-12-25"),end:new Date("2026-12-31"),timezone:"America/Sao_Paulo",filter:"proposal",kinds:new Set(["proposal"])});
  expect(items).toMatchObject([{id:"p1",recordHref:"/propostas?id=p1"},{id:"p1-retorno",name:"Retorno · Contrato",recordHref:"/propostas?id=p1"}]);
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
