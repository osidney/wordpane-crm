import type { Provider } from "./marketing";
export const advisors = [
  {
    name: "Helena",
    role: "Estratégia",
    question:
      "Priorize três decisões para o próximo período com base na receita atribuída, nos recebimentos e nos riscos de rastreamento. Identifique o que falta medir.",
  },
  {
    name: "Max",
    role: "Tráfego pago",
    question:
      "Compare custo por lead qualificado, custo por venda e retorno entre redes. Proponha um teste de verba sem aplicar mudanças e explique o tamanho da amostra.",
  },
  {
    name: "Luna",
    role: "Meta Ads",
    network: "meta",
    question:
      "Analise somente campanhas da Meta. Identifique anúncios que geram cliques sem leads e oportunidades de qualificação no WhatsApp. Não presuma o destino dos anúncios.",
  },
  {
    name: "Theo",
    role: "Google Ads",
    network: "google",
    question:
      "Analise somente Google Ads. Compare custo por venda e qualificação, indique hipóteses de intenção e explique quais termos de pesquisa precisam de revisão sem inventar palavras-chave.",
  },
  {
    name: "Clara",
    role: "Conversões",
    question:
      "Encontre a maior perda entre captação, qualificação, proposta e venda. Sugira como ajustar a abordagem da equipe e medir a mudança.",
  },
  {
    name: "Davi",
    role: "Criativos",
    question:
      "Compare cliques, impressões, vendas e investimento de cada anúncio. Proponha um teste A/B com uma única variável sem presumir o conteúdo das imagens.",
  },
  { name: "Otto", role: "Google Analytics", area: "web" },
  { name: "Maya", role: "SEO", area: "seo" },
] satisfies {
  name: string;
  role: string;
  question?: string;
  network?: Provider;
  area?: "web" | "seo";
}[];
