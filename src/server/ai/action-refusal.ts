import type { Output } from "@/lib/agent-team";
import type { ResultadoEtapa } from "@/server/bot/stage";

type StageRefusal = Extract<ResultadoEtapa, { ok: false }>;
type Issue =
  | { action: "stage"; code: StageRefusal["code"]; message: string }
  | { action: "task"; code: "task_invalid"; message: string };

// Only explicit business refusals, never timeouts or unknown write outcomes.
export class ActionRefusal extends Error {
  constructor(readonly issue: Issue) {
    super(issue.message);
  }
}

export function stageRefusal(result: StageRefusal) {
  // Do not echo model arguments or a list of other destinations into the log.
  const message = result.code === "etapa_desconocida"
    ? "Etapa de destino não encontrada neste funil."
    : result.code === "etapa_no_permitida"
      ? "O funil não permite que a IA avance para essa etapa."
      : result.message;
  return new ActionRefusal({ action: "stage", code: result.code, message });
}

// Fixed flows, approvals and customer commitments keep their own delivery rules.
export function independentReply(output: Output, direct: boolean, issue?: Issue) {
  if (direct) return false;
  const actions = output.plan ?? [output];
  if (issue && (actions.at(-1)?.action !== issue.action ||
      !["funnel_manual", "funnel_criteria", "etapa_no_permitida", "task_invalid"].includes(issue.code)))
    return false;
  if (!actions.every(step => ["qualify", "stage", "task"].includes(step.action))) return false;
  const text = output.reply.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  // A sales question can mention a funnel without claiming that a step ran.
  const claimsChange = /\b(?:moviment\w*|mov[ie]\w*|avanc\w*|transfer\w*|encaminh\w*|agendei|agendad[ao]|confirmad[ao]|registrei|registrad[ao]|atualizei|atualizad[ao]|criei|salvei|anotei|alterei|passei|enviei|ja fiz|feito|pronto)\b/u;
  const claimsState = /\b(?:agora|passou|esta|ficou|vai|ira|vou|vamos|mudou|coloquei|entrou|proxima|seguiu|direcionei|direcionad[ao])\b[^.!?\n]{0,80}\b(?:etapa|fase|pipeline|funil|qualificacao|negociacao|equipe|comercial|atendente|responsavel)\b/u;
  const commitment = /\b(?:tarefas?|follow[- ]?up|ficha|retornarei|retornaremos|ligaremos|ligarei|entraremos em contato|(?:vai|ira|vamos|vou|equipe|time)\b[^.!?\n]{0,60}\b(?:ligar|chamar|retorna\w*|avisar|enviar|entrar em contato|contatar|responder|confirmar|agendar|marcar))\b/u;
  return !claimsChange.test(text) && !commitment.test(text) && !claimsState.test(text);
}
