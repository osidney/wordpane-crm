import type { AiFailure } from "@/lib/ai";

// Somente categorias locais são gravadas na fila. O corpo da resposta pode
// conter dados da empresa, instruções do modelo ou detalhes da credencial.
export function qualificationFailure(failure: AiFailure): string {
  switch (failure.kind) {
    case "credentials":
      return "Provedor de IA ausente. Cadastre a credencial em Configurações → IA.";
    case "invalid_key":
      return "A credencial de IA está pausada. Atualize a chave e teste a conexão.";
    case "credit":
      return "O provedor pausou a credencial por falta de crédito. Confira o saldo e teste a conexão.";
    case "model":
      return "O modelo de IA está em branco. Escolha e salve um modelo em Configurações → IA.";
    case "timeout":
      return "O provedor de IA excedeu o tempo de resposta. Tente analisar a ficha novamente.";
    case "empty":
      return "O provedor de IA devolveu uma resposta vazia. Gere outro rascunho ou escolha outro modelo.";
    case "format":
      return "O modelo devolveu uma resposta fora do formato da qualificação. Gere outro rascunho ou escolha outro modelo.";
    case "network":
      return "O CRM não conseguiu concluir a conexão com o provedor de IA. Confira a conexão em Configurações → IA.";
    case "http": {
      const prefix = `O provedor de IA respondeu com HTTP ${failure.status}. `;
      switch (failure.status) {
        case 401:
          return prefix + "Atualize a chave de acesso e teste a conexão.";
        case 402:
          return prefix + "Confira o saldo e o limite de uso da conta.";
        case 403:
          return (
            prefix + "Confira as permissões da chave e o acesso ao modelo."
          );
        case 404:
          return prefix + "Confira o endereço do provedor e o nome do modelo.";
        case 408:
        case 504:
          return prefix + "Aguarde um momento e gere outro rascunho.";
        case 429:
          return (
            prefix +
            "O limite de requisições foi atingido. Aguarde antes de tentar novamente."
          );
        default:
          return (
            prefix +
            (failure.status >= 500
              ? "O serviço está indisponível. Tente novamente mais tarde."
              : "Revise o provedor e o modelo em Configurações → IA.")
          );
      }
    }
  }
}

export function interruptedQualification(phase: "company" | "generation" | "saving") {
  return {
    company: "Falha ao ler a ficha da empresa. Verifique o cadastro e repita a análise.",
    generation: "A geração do rascunho foi interrompida sem diagnóstico do provedor. Repita a análise.",
    saving: "A análise retornou, mas houve erro ao preparar ou salvar o rascunho. Repita a análise.",
  }[phase];
}
