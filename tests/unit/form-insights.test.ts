import { expect, it } from "vitest";
import { trafficSource, sourceLabel, viewSource } from "@/lib/form-traffic";
import { formChanges } from "@/components/forms/changes";
import { type Design } from "@/lib/form-studio";
import { type FormCounts, summarizeForms } from "@/server/forms/insights";

const row: FormCounts = {
  source:"instagram", version:1, currency:"BRL", views:10, answers:2, external:0,
  linked:1, won:1, cents:"12501",
};
it("a origem usa categorias fechadas e não exibe identificadores nem consultas arbitrárias", () => {
  expect(trafficSource({utm_source:" IG ",fbclid:"nao-exibir"})).toBe("instagram");
  expect(trafficSource({fbc:"id"})).toBe("meta");
  expect(trafficSource({ttclid:"id"})).toBe("tiktok");
  expect(trafficSource({gclid:"x",fbclid:"y"})).toBe("unknown");
  expect(trafficSource({utm_source:"nome@example.org"})).toBe("other");
  expect(viewSource("legacy")).toBe("unknown");
  expect(viewSource("constructor")).toBe("unknown");
  expect(sourceLabel("nome@example.org")).toBe("Sem origem identificada");
  expect(sourceLabel(null)).toBe("Sem histórico de origem");
});
it("separa contagens, moedas e versões, sem inventar taxas para canais sem visitas", () => {
  const data=summarizeForms([
    row,
    {...row,version:2,currency:"USD",views:0,cents:"170"},
    {...row,version:2,source:"google",views:0,linked:0,won:0,cents:null},
    {...row,version:null,source:null,views:2,linked:0,won:0,cents:null},
  ],true,true);
  expect(data.totals).toMatchObject({views:12,answers:8,won:2,amounts:["BRL 125,01","USD 1,70"]});
  expect(data.versions.map(v=>v.label)).toEqual(["V2","V1","Sem versão registrada"]);
  expect(data.sources.find(r=>r.label==="Google")?.conversion).toBeNull();
  expect(data.sources.find(r=>r.label==="Instagram")?.conversion).toBe(.4);
});
it("agrega respostas externas sem afetar a conversão do formulário e respeita o acesso comercial", () => {
  const data=summarizeForms([row,{...row,external:2,views:0,version:null}],false,false);
  expect(data.totals).toMatchObject({conversion:.2,answers:4,external:2,won:0,linked:0,amounts:[]});
  expect(data.versions).toEqual([]);
});
it("não soma vendas sem valor e conserva os centavos", () => {
  const data=summarizeForms([row,{...row,cents:"99"},{...row,cents:null}],true,true);
  expect(data.totals).toMatchObject({won:3,amounts:["BRL 126,00"]});
});

const a: Design = {
  title:"Teste",intro:"",button:"Enviar",success:"Recebido",color:"#007d3b",
  owner:"m",stage:"",minutes:60,rotate:false,whatsapp:"",greeting:"",schedule:true,
  fields:[{id:"id",kind:"hidden",hint:"dado interno",label:"Marca",required:false,target:"custom",choices:""}],
};
const team = {members:[{id:"m",name:"Maria"}],current:"m"};
it("compara o conteúdo por campo mesmo com mudanças de ordem e oculta valores internos", () => {
  const b: Design={...a,title:"Novo",fields:[
    {id:"id2",kind:"text",hint:"",label:"Nome",required:true,target:"name",choices:""},
    {...a.fields[0]!,hint:"outro dado"},
  ]};
  const changes=formChanges(a,b,team,[]);
  expect(changes.map(x=>x.title)).toEqual(["Título","Valor oculto alterado","Campo adicionado"]);
  expect(JSON.stringify(changes)).not.toContain("dado");
  expect(formChanges(b,a,team,[]).some(x=>x.title==="Campo removido")).toBe(true);
  expect(formChanges(a,{...a,paused:true},team,[])).toEqual([]);
});

it("compara versões por origem sem dar crédito ao canal errado ou duplicar vendas", () => {
  const data = [
    row,
    {...row,version:2,views:20,cents:"35000"},
    {...row,version:2,source:"google",views:7,cents:"1200"},
    {...row,version:null,source:null,views:1,answers:1,cents:"500"},
  ];
  const report = summarizeForms(data,true,true);
  expect(report.totals).toMatchObject({views:38,won:4,amounts:["BRL 492,01"]});
  expect(report.versionsBySource.map(v=>v.source)).toEqual(["Google","Instagram"]);
  expect(report.versionsBySource[1]?.versions).toMatchObject([
    {label:"V2",conversion:.1,won:1,amounts:["BRL 350,00"]},
    {label:"V1",conversion:.2,won:1,amounts:["BRL 125,01"]},
  ]);
  expect(report.versionsBySource[0]?.versions).toMatchObject([
    {label:"V2",views:7,won:1,amounts:["BRL 12,00"]},
    {label:"V1",views:0,won:0,amounts:[],conversion:null},
  ]);
  expect(summarizeForms(data,false,true).versionsBySource).toEqual([]);
  expect(summarizeForms(data,true,false).versionsBySource[0]?.versions[0]).toMatchObject({linked:0,won:0,amounts:[]});
});
