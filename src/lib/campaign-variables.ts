import type { Content } from "./wa-campaign";

export const campaignVariables = [
  ["Contato", "primeiro_nome", "Primeiro nome", "Ana"],
  ["Contato", "nome", "Nome completo", "Ana Silva"],
  ["Contato", "empresa_contato", "Empresa do contato", "Estúdio Aurora"],
  ["Contato", "cidade", "Cidade", "Porto Alegre"],
  ["Contato", "estado", "Estado", "RS"],
  ["WhatsApp", "whatsapp", "Número com DDI", "5551999990000"],
  ["WhatsApp", "telefone", "Telefone formatado", "+55 (51) 99999-0000"],
  ["CRM", "empresa", "Minha empresa", "WordPane"],
  ["CRM", "responsavel", "Responsável pelo atendimento", "Marina"],
  ["CRM", "funil", "Funil", "Vendas"],
  ["CRM", "etapa", "Etapa da negociação", "Proposta"],
  ["CRM", "servico", "Serviço de interesse", "Consultoria"],
] as const;

type Key = typeof campaignVariables[number][1];
export type CampaignValues = Partial<Record<Key,string | null>>;
const example = Object.fromEntries(campaignVariables.map(([,key,,sample])=>[key,sample]));
const token = /\{\{\s*([a-z_0-9]+)\s*(?:\|([^{}]*))?\}\}/gi;

export function campaignKeys(text:string) {
  return Array.from(text.matchAll(token), m=>m[1]!.toLowerCase());
}

export function renderCampaignText(text:string, values:CampaignValues) {
  return text.replace(token, (_,raw:string,fallback?:string)=>{
    const key = raw.toLowerCase() as Key;
    if (!campaignVariables.some(([,id])=>id===key)) return _;
    const name = values.nome?.trim();
    const value = key==="primeiro_nome" ? name?.split(/\s+/)[0] : values[key];
    return value?.trim().replace(/[\r\n\t]+/g," ") || fallback?.trim() || "";
  });
}
export function previewCampaignText(text:string) {
  return renderCampaignText(text,example);
}

// Only message content is editable. Never substitute identifiers, URLs or button actions.
export function mapCampaignText(c:Content, render:(s:string)=>string):Content {
  switch(c.kind){
    case "text": return {...c,body:render(c.body)};
    case "media": return {...c,caption:render(c.caption)};
    case "poll": return {...c,question:render(c.question)};
    case "meta": return {...c,variables:c.variables.map(render),cards:c.cards?.map(card=>({...card,variables:card.variables.map(render)}))};
    case "interactive": {
      const d=c.data, text=render(d.text);
      return {...c,data:d.type==="buttons" ? {...d,text} : {...d,text,cards:d.cards.map(card=>({...card,text:render(card.text)}))}};
    }
  }
}

export function messageKeys(c:Content) {
  const keys = new Set<string>();
  mapCampaignText(c,text=>{for(const key of campaignKeys(text)) keys.add(key); return text;});
  return keys;
}
