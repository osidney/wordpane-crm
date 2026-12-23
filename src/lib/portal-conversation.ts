export const accessProfiles = {
  support: {
    label: "Atendimento",
    description: "Pode abrir solicitações e acompanhar o suporte.",
  },
  finance: {
    label: "Financeiro",
    description: "Pode consultar cobranças e documentos financeiros.",
  },
  manager: {
    label: "Gestor do cadastro",
    description:
      "Inclui atendimento, financeiro e gestão dos usuários deste cliente.",
  },
} as const;
export type AccessRole = keyof typeof accessProfiles;
export type PortalIntent = "support" | "finance" | "access";
export type PortalCard = {
  email: string | null;
  role: AccessRole | null;
  status: "missing" | "available" | "active" | "review";
  ready: boolean;
  url: string;
  intent: PortalIntent | null;
};

// Sinal de interesse apenas. Não é uma autorização nem define privilégios.
export function portalIntent(text: string): PortalIntent | null {
  const normalized = text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (
    /\b(nao quero|nao preciso|nao envie|dispenso|cancelar|revogar|excluir|remover)\b/.test(
      normalized,
    )
  )
    return null;
  if (
    !/\b(onde|como|quero|preciso|acessar|acesso|entrar|ver|visualizar|consultar|baixar|obter|acompanhar|abrir|reenviar|convite|login|link)\b/.test(
      normalized,
    )
  )
    return null;
  if (/\b(faturas?|boletos?|notas? fiscais?|nota fiscal)\b/.test(normalized))
    return "finance";
  if (/\b(chamados?|solicitacoes|solicitacao|tickets?)\b/.test(normalized))
    return "support";
  if (
    /\b(portal|area do cliente|meu curso|meus cursos|meu contrato|meus contratos|meu certificado)\b/.test(
      normalized,
    )
  )
    return "access";
  return null;
}
export function accessState(
  email: string | null,
  match?: { same: boolean; active: boolean; role: AccessRole },
): Pick<PortalCard, "status" | "role"> {
  if (!email) return { status: "missing", role: null };
  if (!match) return { status: "available", role: null };
  if (!match.same || !match.active) return { status: "review", role: null };
  return { status: "active", role: match.role };
}
