export const verticalCatalog = {
  agro: { name: "Agro", path: "/agro", description: "Carteira rural, catálogo e cotações por propriedade e safra." },
  projects: { name: "Projetos", path: "/projetos", description: "Gerencie etapas, tarefas, entregas, horas e custos dos projetos." },
  agency: { name: "Agências", path: "/agencias", description: "Contas, projetos, entregas, aprovações e contratos de clientes." },
  aesthetics: { name: "Estéticas", path: "/esteticas", description: "Avaliações, procedimentos e acompanhamento de sessões e pacotes." },
  barber: { name: "Barbearias", path: "/barbearias", description: "Agendamento por barbeiro, histórico de cortes, pacotes e retornos." },
  petshop: { name: "Pet shops", path: "/petshops", description: "Tutores, pets, reservas e acompanhamento dos serviços." },
  legal: { name: "Advocacia", path: "/advocacia", description: "Triagem, verificação de conflitos, contratação e acompanhamento de casos." },
  food: { name: "Cardápio e Pedidos", path: "/cardapios", description: "Venda pelo cardápio digital e organize pedidos de retirada e entrega." },
  clinic: { name: "Clínicas", path: "/clinicas", description: "Recepção, consultas, profissionais, retornos e lista de espera." },
} as const;

export type VerticalId = keyof typeof verticalCatalog;
export const verticalIds = Object.keys(verticalCatalog) as VerticalId[];

export function isVerticalId(value: string): value is VerticalId {
  return Object.hasOwn(verticalCatalog, value);
}
