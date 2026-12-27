import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ISql } from "postgres";
import type { SessionContext } from "@/lib/auth/session";
import { deliveryRevision, reviseDelivery } from "@/server/agency/delivery";
import { AgencyWorkspace } from "@/app/(app)/agencias/workspace";
import { ProjectPortfolio } from "@/app/(app)/projetos/portfolio";
import { ProjectAccount } from "@/app/(app)/projetos/account";
import { Quotes } from "@/app/(app)/agro/quotes";

const { list } = vi.hoisted(() => ({ list:vi.fn() }));
vi.mock("@/server/analytics/period",()=>({businessTimezone:async()=>"America/Sao_Paulo"}));
vi.mock("@/server/projects/service",()=>({
  projectPageSize:1,projectList:list,
  portfolioTotals:async()=>({active:136,planned:32,late:7,done:201}),
}));
vi.mock("@/app/(app)/projetos/actions",()=>({projectAction:vi.fn()}));
vi.mock("@/app/(app)/agencias/actions",()=>({agencyAction:vi.fn()}));
vi.mock("@/components/record-labels",()=>({RecordChips:()=>null}));

const project="402e30f4-dd27-44a1-b873-77821f5677f1";
const delivery="92c34a4f-f73f-484e-9b42-0ff4dc919ebc";
const revision = {
  op:"reviseDelivery",project,delivery,previous:"changes",title:"Capa revisada",description:"Versão 2",
  artifact:"https://example.test/capa",due:"2027-01-31",
};

describe("Aprovação de entregas",()=>{
  it.each([
    {previous:"review"},{previous:"approved"},{artifact:"http://example.test"},
    {artifact:"https://nome:senha@example.test"},{due:"2027-02-29"},{project:"outra conta"},
  ])("recusa transição ou dados inválidos %o",change=>{
    expect(deliveryRevision.safeParse({...revision,...change}).success).toBe(false);
  });

  it("mantém o rascunho privado e só confirma a revisão quando a linha foi alterada",async()=>{
    const update = vi.fn().mockResolvedValueOnce([{id:delivery}]).mockResolvedValueOnce([]).mockResolvedValueOnce([{id:delivery}]);
    const db = update as unknown as ISql;
    const draft = deliveryRevision.parse({...revision,previous:"draft",artifact:"",due:""});
    expect(draft.artifact).toBeNull();
    expect(draft.due).toBeNull();
    expect(await reviseDelivery(db,"org","conta",draft)).toEqual({notice:"Rascunho atualizado."});
    const corrected = deliveryRevision.parse(revision);
    expect((await reviseDelivery(db,"org","conta",corrected)).error).toBeTruthy();
    expect((await reviseDelivery(db,"org","conta",corrected)).notice).toMatch(/reenviada/);
    expect(update.mock.calls[2]).toEqual(expect.arrayContaining(["org","conta",project,delivery,"changes"]));
  });
});

describe("Navegação das contas",()=>{
  const account = (granted:boolean, task?:{hasTask:boolean;taskId:string|null}) => {
    const data = {
      account:{id:"conta",name:"Ateliê",brand:"Marca",channels:"Site"},
      contacts:[{id:"c",name:"Nome do cliente",role:"main"}],options:[],
      projects:[{id:project,title:"Campanha",published:true,state:"active",due:"2027-01-31"}],
      deliveries:[{id:delivery,projectId:project,title:"Capa",state:"changes",due:"2027-01-30"}],
      contracts:[{id:"a",title:"Plano",state:"active",starts:"2026-01-01",renews:"2027-01-31",monthlyCents:null}],
      requests:task?[{id:"solicitacao",title:"Ajustar a capa",name:"Ana",state:"open",...task}]:[],proposals:[],recurring:[],
    } as unknown as Parameters<typeof AgencyWorkspace>[0]["data"];
    return renderToStaticMarkup(createElement(AgencyWorkspace,{data,search:"",access:{
      operate:granted,contacts:granted,projects:granted,agenda:granted,inbox:granted,portal:granted,
      financeWrite:false,recurring:false,proposals:false,requests:!!task,tasks:granted,convert:granted,
    }}));
  };
  it("aponta para as linhas corretas na Agenda e para o único projeto",()=>{
    const html=account(true);
    expect(html).toContain('id="projeto-'+project+'"');
    expect(html).toContain('id="entrega-'+delivery+'"');
    expect(html).toContain('id="contrato-a"');
    expect(html).toContain("/projetos?projeto="+project);
    expect(html).toContain("2027-01-30#delivery-agency-delivery:"+delivery);
    expect(html).toContain("2027-01-31#renewal-agency-contract:a");
    expect(html).toContain("Revisar e reenviar");
  });
  it("respeita as permissões de origem e destino",()=>{
    const html=account(false);
    expect(html).toContain("Campanha");
    for (const forbidden of ["Nome do cliente","/inbox?","/projetos?","/agenda?","Revisar e reenviar","Atualizar projeto"]) {
      expect(html).not.toContain(forbidden);
    }
  });
  it("mantém uma única conversão mesmo quando a tarefa só é visível a outro participante",()=>{
    const restricted=account(true,{hasTask:true,taskId:null});
    expect(restricted).toContain("Tarefa já vinculada");
    expect(restricted).not.toContain("/tarefas/");
    expect(restricted).not.toContain("Criar tarefa");
    const participant=account(true,{hasTask:true,taskId:"tarefa"});
    expect(participant).toContain("/tarefas/tarefa");
    expect(participant).not.toContain("Criar tarefa");
    expect(account(true,{hasTask:false,taskId:null})).toContain("Criar tarefa");
    expect(account(false,{hasTask:true,taskId:"tarefa"})).not.toContain("/tarefas/");
  });
});

describe("Carteira de projetos",()=>{
  const actor = {organizationId:"org"} as SessionContext;
  it("aplica o filtro antes de paginar e mantém os totais da carteira",async()=>{
    list.mockResolvedValueOnce([{id:project,title:"Catálogo",account:"Ateliê",state:"active",due:"2020-01-01"},{title:"Próximo"}]);
    const html=renderToStaticMarkup(await ProjectPortfolio({actor,write:true,params:{situacao:"late",busca:"  Ana ",pagina:"2"}}));
    expect(list).toHaveBeenLastCalledWith(actor,"Ana",undefined,expect.objectContaining({state:"late",page:2}));
    expect(html).toContain("busca=Ana&amp;situacao=late&amp;pagina=3");
    expect(html).toContain("<strong>136</strong>");
    expect(html).toContain("Catálogo");
    expect(html).not.toContain("Próximo");
  });
  it("ignora páginas e estados inválidos, com saída para a busca vazia",async()=>{
    list.mockResolvedValueOnce([]);
    const html=renderToStaticMarkup(await ProjectPortfolio({actor,write:false,params:{situacao:"x",busca:"nome",pagina:"-1"}}));
    expect(list).toHaveBeenLastCalledWith(actor,"nome",undefined,expect.objectContaining({state:"all",page:1}));
    expect(html).toContain("Nenhum projeto encontrado");
    expect(html).toContain("Limpar");
  });
  it("não oferece uma nova conta a quem só pode selecionar uma existente",()=>{
    const html=renderToStaticMarkup(createElement(ProjectAccount,{accounts:[{id:"1",name:"Ateliê"}],contacts:[],proposal:false,canCreate:false}));
    expect(html).toContain("Ateliê");
    expect(html).not.toContain("nova conta");
    expect(html).not.toContain('name="contact"');
  });
});

describe("Cotações do Agro",()=>{
  const quote = {id:"q",title:"Solo",propertyId:"p",property:"Fazenda",customerName:"Ana",validUntil:"2027-01-31",totalCents:23800};
  it("mostra o vínculo com a propriedade e a validade somente para propostas enviadas",()=>{
    const rows=[{...quote,status:"published" as const,sent:true},{...quote,id:"a",status:"published" as const,sent:false}];
    const html=renderToStaticMarkup(createElement(Quotes,{rows,agenda:true,edit:true,detail:false,filtered:false}));
    expect(html).toContain("/agro?propriedade=p");
    expect(html).toContain("2027-01-31#proposal-q");
    expect(html).not.toContain("#proposal-a");
    expect(html).not.toContain("Editar rascunho");
  });
  it("não oferece Agenda nem edição sem acesso",()=>{
    const rows=[{...quote,status:"draft" as const,sent:false},{...quote,id:"a",status:"published" as const,sent:true}];
    const html=renderToStaticMarkup(createElement(Quotes,{rows,agenda:false,edit:false,detail:true,filtered:false}));
    expect(html).not.toContain("/agenda?");
    expect(html).not.toContain("editar=1");
    expect(html).toContain("/propostas?id=q");
  });
});
