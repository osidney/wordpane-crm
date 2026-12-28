import { describe, expect, it } from "vitest";
import type { RadarRule } from "@/lib/prospect-radar";
import { groundRadar, matchRadar, radarDraft, radarInput, radarPrompt, radarQuery, type RadarDiscovery } from "@/server/prospecting/radar-model";

const rule: RadarRule = {id:"1",service:"Site",signal:"keywords",enabled:true,keywords:["site","loja virtual"]};
const original = "https://www.threads.net/test";
function discovery(label:string, source="threads", url=original): RadarDiscovery {
  return {
    companyId:"1",searchId:"2",foundAt:new Date().toISOString(),website:null,sources:["maps",source],
    observations:[{source:source+":123",name:"Aurora",evidence:[{url,label}]}],
  };
}
describe("radar de prospecção",()=>{
  it("reconhece termos inteiros, ignora acentos e ordena pedidos à frente de hipóteses",()=>{
    const request = matchRadar(rule,discovery("Threads · Alguém indica quem faz uma loja virtual?"));
    expect(request).toMatchObject({kind:"request",url:original,source:"threads",score:95});
    expect(matchRadar(rule,discovery("Site da loja virtual pronto!"))).toMatchObject({kind:"opportunity",score:65});
    expect(matchRadar(rule,discovery("Visite nossa cafeteria"))).toBeNull();
    expect(matchRadar({...rule,enabled:false},discovery("Preciso de site"))).toBeNull();
    expect(matchRadar({...rule,keywords:["orçamento"]},discovery("Um ORCAMENTO"))).toBeTruthy();
  });
  it.each(["Não preciso de site","Já resolvi, preciso de um site?","Preciso de café. Nosso site abriu!"])(
    "não eleva um falso pedido — %s", text=>{
      expect(matchRadar(rule,discovery(text))?.kind).toBe("opportunity");
    });
  it.each(["javascript:alert(1)","http://127.0.0.1/","https://x:y@example.org","https://in.localhost","https://threads.net/test?access_token=x"])(
    "não classifica links inválidos como pedido — %s", url=>{
      expect(matchRadar(rule,discovery("Preciso de um site","threads",url))).toMatchObject({url:null,kind:"opportunity"});
    });
  it("confere a rede da publicação antes de sinalizar o pedido",()=>{
    const item=matchRadar(rule,discovery("Preciso de um site","threads","https://www.example.org/post"));
    expect(item?.kind).toBe("opportunity");
  });
  it("exige fonte compatível e distingue a ausência de site nos dados de um pedido",()=>{
    const missing: RadarRule = {...rule,signal:"missing_site",keywords:[]};
    expect(matchRadar(missing,discovery("Aurora"))).toBeNull();
    const row = discovery("Preciso de site","maps");
    expect(matchRadar(missing,row)).toMatchObject({kind:"opportunity",source:"maps"});
    expect(matchRadar(missing,{...row,website:"https://example.org"})).toBeNull();
    expect(matchRadar({...missing,signal:"advertiser"},row)).toBeNull();
    expect(matchRadar({...missing,signal:"advertiser"},discovery("Anúncio","meta_ads"))?.kind).toBe("opportunity");
  });
  it("preserva o vínculo do trecho com a própria fonte e remove dados diretos antes da IA",()=>{
    const row = discovery("Quem faz sites?");
    row.observations.push({source:"maps:321",evidence:[{url:"https://maps.google.com/",label:"Preciso de site. teste@exemplo.org. 11 99123-4444"}]});
    const matched = matchRadar(rule,row)!;
    expect(matched).toMatchObject({kind:"opportunity",source:"maps",url:"https://maps.google.com/"});
    expect(radarPrompt({...matched,...rule})[1]?.content).not.toMatch(/99123|teste@|maps.google/);
  });
  it("rejeita citações inventadas e impede a IA de criar pedidos ou induzir contato",()=>{
    const item = {...rule,...matchRadar(rule,discovery("Site comercial"))!};
    expect(groundRadar(item,{verdict:"request",next:"check_request",quote:"Site comercial"})).toBeNull();
    expect(groundRadar(item,{verdict:"opportunity",next:"check_site",quote:"Meu site caiu"})).toBeNull();
    expect(groundRadar(item,{verdict:"uncertain",next:"check_request",quote:"Site"})).toMatchObject({next:"investigate"});
    expect(radarDraft.safeParse({verdict:"request",next:"send",quote:"Site"}).success).toBe(false);
  });
  it("valida consentimento da consulta, regras e filtros",()=>{
    expect(radarInput.safeParse({op:"analyze",id:"02501897-9420-4647-be15-93435bd5e034",confirmed:false}).success).toBe(false);
    const create={op:"create",service:"Site",signal:"keywords",keywords:[],backfill:true};
    expect(radarInput.safeParse(create).success).toBe(false);
    expect(radarInput.safeParse({...create,keywords:["site"]}).success).toBe(true);
    expect(radarInput.safeParse({...create,keywords:Array(11).fill("site")}).success).toBe(false);
    expect(radarQuery.safeParse({page:0}).success).toBe(false);
  });
});
