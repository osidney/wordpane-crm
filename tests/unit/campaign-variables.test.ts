import { it,expect } from "vitest";
import { campaignVariables, mapCampaignText, messageKeys, previewCampaignText, renderCampaignText } from "@/lib/campaign-variables";
import type { Content } from "@/lib/wa-campaign";

it("preenche a prévia de todas as variáveis disponíveis",()=>{
  for(const [,key,,sample] of campaignVariables)
    expect(previewCampaignText("{{"+key+"}}")).toBe(sample);
});
it("preserva texto literal, aceita alternativa e não reprocessa dados do cadastro",()=>{
  expect(renderCampaignText("Oi {{primeiro_nome}}, {{nome}} · {{cidade|sua região}} · {{estado}}!",{
    nome:"Ana $& {{etapa}}", etapa:"Teste",
  })).toBe("Oi Ana, Ana $& {{etapa}} · sua região · !");
});
it("personaliza campos de modelos oficiais e mantém as mídias intactas",()=>{
  const c:Content={kind:"meta",model:"modelo",variables:["{{nome}}"],cards:[{media:"https://example.org/image",variables:["{{whatsapp}}"]}]};
  expect([...messageKeys(c)]).toEqual(["nome","whatsapp"]);
  expect(mapCampaignText(c, previewCampaignText)).toEqual({...c,variables:["Ana Silva"],cards:[{media:"https://example.org/image",variables:["5551999990000"]}]});
});
it("preserva os identificadores interativos da automação",()=>{
  const c:Content={kind:"interactive",model:"teste",data:{type:"buttons",text:"Olá {{primeiro_nome}}",buttons:[{id:"{{nome}}",type:"REPLY",text:"Sim"}]}};
  expect(mapCampaignText(c,previewCampaignText)).toEqual({...c,data:{...c.data,text:"Olá Ana"}});
});
