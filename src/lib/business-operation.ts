import type { BusinessConversationRecord } from "./business-conversation";
import type { VerticalId } from "./verticals";

export type BusinessOption = {
  label: string;
  token: string;
  text?: string;
  day?: string;
  price?: boolean;
};
export type AssistedRecord = BusinessConversationRecord & {
  operation?: BusinessOption;
};

export function operationSpec(
  module: VerticalId,
  r: BusinessConversationRecord,
) {
  const query = new URL(r.href, "https://crm.invalid").searchParams;
  switch (module) {
    case "clinic":
    case "barber":
      return r.status === "Agendado" && query.has("atendimento")
        ? { label: "Confirmar atendimento", action: "confirm" }
        : undefined;
    case "petshop":
      if (!query.has("reserva")) return;
      switch (r.status) {
        case "Agendado":
          return { label: "Registrar chegada do pet", action: "receive" };
        case "Recebido":
          return { label: "Iniciar atendimento do pet", action: "start" };
        case "Em atendimento":
          return { label: "Marcar como pronto para retirada", action: "ready" };
        case "Retirado":
          return { label: "Criar lembrete de retorno", action: "reminder" };
        default:
          return;
      }
    case "food":
      if (r.status === "Novo")
        return { label: "Iniciar preparo", action: "preparing" };
      if (r.status === "Em preparo")
        return { label: "Marcar pedido como pronto", action: "ready" };
      return;
    case "legal":
      return {
        label: "Registrar nota interna",
        text: "Nota privada do caso",
        action: "note",
      };
    case "projects":
      return {
        label: "Adicionar etapa",
        text: "Nome da etapa",
        day: "Prazo",
        action: "milestone",
      };
    case "agency":
      return {
        label: "Criar projeto na conta",
        text: "Nome do projeto",
        day: "Entrega prevista",
        action: "project",
      };
    case "aesthetics":
      return {
        label: "Agendar tarefa de retorno",
        day: "Dia do retorno às 9h",
        action: "followup",
      };
    case "agro":
      return {
        label: "Criar cotação em rascunho",
        text: "Produto ou serviço",
        price: true,
        day: "Validade e vencimento",
        action: "quote",
      };
  }
}
