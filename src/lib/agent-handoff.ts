import { normalize } from "./agent-graph";

export const humanKeywords =
  "falar com humano,falar com uma pessoa,atendente humano,quero um atendente,falar com atendente,falar com um humano";

export const humanInstruction =
  "Só classifique como pedido humano uma solicitação direta de transferência agora, na mensagem atual. Menções, relatos, exemplos, negativas, hipóteses e agendar com outra pessoa não são pedidos de transferência. Em caso de ambiguidade continue com o agente atual e peça esclarecimento.";

const person = /\b(human[oa]s?|atendentes?|pessoa|alguem|equipe|operadora?|consultor|vendedor|especialista|suporte)\b/;
const schedule = /\b(agend\w*|marcar|remarcar|horario|reuniao|consulta|amanha|depois|mais tarde|semana que vem|proxima semana)\b/;
const deferred = /\b(?:para|pra) (?:amanha|depois|mais tarde|(?:a )?(?:semana que vem|proxima semana))\b/;
const greeting = /^(?:(?:oi|ola|alo|bom dia|boa tarde|boa noite|por favor|por gentileza|agora|sim|eu|voce|voces|me|so|ja) )+/;
const want = /^(?:quero|queria|gostaria de|prefiro|preciso de|preciso|posso|poderiam?|pode|podem|da para|tem como|seria possivel|consigo) (?:(?:me|eu) )?/;
const transfer = /^(?:(?:falar|conversar) com |(?:coloque|coloca|colocar|ponha) em contato com |(?:passar|passa|passe|transferir|transfira|transfere|encaminhar|encaminhe|chamar|chama|chame|conectar)(?: me)? (?:(?:para|pra|pro|com) )?|ser atendid[oa] por |ser (?:transferid|encaminhad|direcionad)[oa] (?:para|pra|pro|a) )/;
const destination = /^(?:(?:um|uma|o|a) )?(?:(?:ser )?human[oa]|atendente(?: human[oa])?|atendimento humano|agente human[oa]|pessoa(?: de verdade| real)?|operadora?)(?: agora)?(?: por favor| por gentileza| pfv| aqui| mesmo| (?:para|pra|sobre) .+)?$/;
const teamMember = /^alguem (?:da (?:sua )?equipe|do (?:seu )?(?:time|atendimento|suporte))(?: agora)?(?: por favor| por gentileza| pfv)?$/;

function directRequest(clause: string) {
  const request = clause.replace(greeting, "").replace(want, "");
  const subject = request.replace(transfer, "");
  return destination.test(subject) || (request !== subject && teamMember.test(subject));
}

export function humanIntent(text: string) {
  const plain = normalize(text);
  // Evaluate independent requests separately, without treating quoted examples as commands.
  const clauses = text.replace(/["“«][^"”»]*["”»]/g, " exemplo ")
    .split(/[.!?;\n]+|\b(?:mas|porém)\b/iu);
  for (const part of clauses) {
    const clause = normalize(part);
    if (deferred.test(clause)) continue;
    if (directRequest(clause)) return "request";
    // "Não consigo acessar, quero falar com uma pessoa" tem uma nova
    // solicitação. Não separe infinitivos negados, relatos nem hipóteses.
    if (!/\b(se|caso|exemplo|quando|disse|dizer|disser|diga|falei|escrevi|talvez)\b/.test(clause) &&
        part.split(",").slice(1).some(piece => {
          const tail = normalize(piece).replace(greeting, "");
          return (want.test(tail) || (!/\bnao\b/.test(clause) && transfer.test(tail))) &&
            directRequest(tail);
        })) return "request";
  }
  if (schedule.test(plain) && person.test(plain)) return "schedule";
  if (/\b(human[oa]s?|atendentes?|pessoa|operadora?)\b/.test(plain)) return "mention";
  return "other";
}

// Keep independent business triggers (e.g. "fraude") even in a mixed list.
export function businessTriggers(keywords: string) {
  return keywords.split(",").filter(k => !person.test(normalize(k))).join(",");
}
