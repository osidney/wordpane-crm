import type { CampaignRow, Overview } from "./types";

export type DirectoryFilters = {
  search: string;
  sender: string;
  status: string;
  order: "recent" | "replies" | "attention" | "start";
  page: number;
};

export const initialFilters: DirectoryFilters = {
  search: "", sender: "", status: "all", order: "recent", page: 1,
};

export function senderName(row: CampaignRow, connections: Overview["connections"]) {
  return connections.find(c => c.id === row.spec.sender)?.name
    || (row.spec.sender ? "Conexão indisponível" : "Sem conexão");
}

function normalize(text: string) {
  return text.trim().normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
}

function startTime(row: CampaignRow) {
  const start = Date.parse(row.due || row.spec.startsAt || "");
  return Number.isFinite(start) ? start : Infinity;
}

export function campaignDirectory(data: Overview, filters: DirectoryFilters, results: boolean) {
  const { sender, order, status } = filters;
  const query = normalize(filters.search);
  const campaigns = results ? data.campaigns.filter(c => c.state !== "draft") : data.campaigns;
  const matching = campaigns.filter(c => {
    if (sender && sender !== c.spec.sender) return false;
    const statusMatches = status === "all" || c.state === status ||
      (status === "attention" && c.attention > 0) || (status === "replied" && c.replies > 0);
    if (!statusMatches) return false;
    return !query || normalize(c.name).includes(query) || normalize(senderName(c, data.connections)).includes(query);
  });
  // A API entrega as campanhas mais recentes primeiro. Empates preservam essa ordem.
  if (order === "attention") matching.sort((a, b) => b.attention - a.attention);
  if (order === "replies") matching.sort((a, b) => b.replies - a.replies);
  if (order === "start") matching.sort((a, b) => startTime(a) - startTime(b));

  const perPage = 12;
  const pages = Math.max(1, Math.ceil(matching.length / perPage));
  const page = Math.min(Math.max(filters.page, 1), pages);
  return {
    campaigns,
    page, pages,
    count: matching.length,
    rows: matching.slice((page - 1) * perPage, page * perPage),
  };
}
