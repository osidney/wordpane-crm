import { normalize } from "./agent-graph";

export const humanKeywords =
  "falar com humano,falar com uma pessoa,atendente humano,quero um atendente,falar com atendente,falar com um humano";

export const humanInstruction =
  "Só classifique como pedido humano uma solicitação direta de transferência agora, na mensagem atual. Menções, relatos, exemplos, negativas, hipóteses e agendar com outra pessoa não são pedidos de transferência. Em caso de ambiguidade continue com o agente atual e peça esclarecimento.";

const person = /\b(human[oa]s?|atendentes?|pessoa|alguem|equipe|operador|consultor|vendedor|especialista|suporte)\b/;
const schedule = /\b(agend\w*|marcar|remarcar|horario|reuniao|consulta|amanha|depois|mais tarde|semana que vem)\b/;
const greeting = /^(?:(?:oi|ola|bom dia|boa tarde|boa noite|por favor|agora|sim|eu|voce|voces|me|so|ja) )+/;
const want = /^(?:quero|queria|gostaria de|prefiro|preciso de|preciso|posso|poderia|pode|podem|da para|tem como|seria possivel|consigo) (?:me )?/;
const transfer = /^(?:(?:falar|conversar) com |(?:passar|passa|passe|transferir|transfira|transfere|encaminhar|encaminhe|chamar|chama|chame|conectar)(?: me)? (?:(?:para|pra|com) )?|ser atendid[oa] por )/;
const destination = /^(?:(?:um|uma|o|a) )?(?:human[oa]|atendente(?: human[oa])?|atendimento humano|pessoa(?: de verdade)?|operador)(?: agora| por favor| pfv| aqui| mesmo| para .+| pra .+)?$/;

function directRequest(clause: string) {
  const subject = clause.replace(greeting, "").replace(want, "").replace(transfer, "");
  return destination.test(subject);
}

export function humanIntent(text: string) {
  const plain = normalize(text);
  // Evaluate independent requests separately, without treating quoted examples as commands.
  const clauses = text.replace(/["“«][^"”»]*["”»]/g, " exemplo ")
    .split(/[.!?;\n]+|\b(?:mas|porém)\b/iu);
  for (const part of clauses) {
    const clause = normalize(part);
    if (directRequest(clause)) return "request";
    // A request may follow a topic, but never detach a conditional or a negation.
    if (!/\b(se|nao|caso|exemplo|quando|disse)\b/.test(clause) &&
        part.split(",").slice(1).some(piece => {
          const tail = normalize(piece);
          return (want.test(tail) || transfer.test(tail)) && directRequest(tail);
        })) return "request";
  }
  if (schedule.test(plain) && person.test(plain)) return "schedule";
  if (/\b(human[oa]s?|atendentes?|pessoa|operador)\b/.test(plain)) return "mention";
  return "other";
}

// Keep independent business triggers (e.g. "fraude") even in a mixed list.
export function businessTriggers(keywords: string) {
  return keywords.split(",").filter(k => !person.test(normalize(k))).join(",");
}
