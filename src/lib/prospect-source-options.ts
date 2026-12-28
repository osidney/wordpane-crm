/** Public choices only. Actor identifiers, pricing and credentials stay on the server. */
export const sources = {
  maps: "Google Maps",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
  website: "Sites",
  cnpj: "CNPJ",
  bing: "Bing Maps",
  ifood: "iFood",
  mercadolivre: "Mercado Livre",
  olx: "OLX",
  threads: "Threads",
  x: "X (Twitter)",
  pinterest: "Pinterest",
  reddit: "Reddit",
  meta_ads: "Anúncios Meta",
  linkedin_jobs: "Vagas LinkedIn",
} as const;
export type ProspectSource = keyof typeof sources;

export const sourceGroups = {
  Empresas: ["maps", "cnpj", "bing", "website"],
  "Redes sociais": [
    "instagram",
    "linkedin",
    "facebook",
    "tiktok",
    "youtube",
    "threads",
    "x",
    "pinterest",
    "reddit",
  ],
  Marketplaces: ["ifood", "mercadolivre", "olx"],
  "Sinais de compra": ["meta_ads", "linkedin_jobs"],
} satisfies Record<string, ProspectSource[]>;

export const sourceHints: Record<ProspectSource, string> = {
  maps: "Negócios locais",
  linkedin: "Empresas por porte",
  instagram: "Perfis e interações",
  facebook: "Páginas e posts",
  tiktok: "Perfis e vídeos",
  youtube: "Canais e comentários",
  website: "Sites e contatos",
  cnpj: "CNAE e abertura",
  bing: "Endereços e sites",
  ifood: "Restaurantes",
  mercadolivre: "Vendedores",
  olx: "Anunciantes profissionais",
  threads: "Pedidos e menções",
  x: "Posts recentes",
  pinterest: "Pins e criadores",
  reddit: "Discussões públicas",
  meta_ads: "Anunciantes ativos",
  linkedin_jobs: "Empresas contratando",
};

// The first key of each select represents an omitted filter. The server validates
// all submitted keys, even if a client bypasses the form.
export const sourceFilters = {
  mapsSite: [
    "maps",
    "Google Maps · site",
    { "": "Com ou sem site", withoutWebsite: "Sem site", withWebsite: "Com site" },
  ],
  mapsStars: [
    "maps",
    "Google Maps · nota mínima",
    { "": "Qualquer nota", three: "3 ou mais", four: "4 ou mais", fourAndHalf: "4,5 ou mais" },
  ],
  linkedinSize: [
    "linkedin",
    "LinkedIn · funcionários",
    {
      "": "Todos os portes",
      "1-10": "1 a 10",
      "11-50": "11 a 50",
      "51-200": "51 a 200",
      "201-500": "201 a 500",
      "501-1000": "501 a 1.000",
      "1001-5000": "1.001 a 5.000",
      "5001-10000": "5.001 a 10.000",
      "10001+": "Mais de 10.000",
    },
  ],
  instagram: [
    "instagram",
    "Instagram · buscar por",
    {
      "": "Perfis",
      posts: "Hashtag · posts",
      reels: "Hashtag · reels",
      comments: "Comentários de posts e reels",
    },
  ],
  facebook: [
    "facebook",
    "Facebook · buscar por",
    { "": "Páginas", posts: "Publicações", reels: "Reels" },
  ],
  tiktok: [
    "tiktok",
    "TikTok · buscar por",
    { "": "Perfis", videos: "Vídeos", hashtags: "Hashtag" },
  ],
  youtube: [
    "youtube",
    "YouTube · buscar por",
    { "": "Canais e vídeos", comments: "Comentários de vídeos" },
  ],
  cnpjDate: [
    "cnpj",
    "CNPJ · abertura",
    {
      "": "Qualquer data",
      "1 month": "Último mês",
      "3 months": "Últimos 3 meses",
      "6 months": "Últimos 6 meses",
    },
  ],
  cnpjSize: [
    "cnpj",
    "CNPJ · porte",
    { "": "Todos os portes", ME: "Microempresa", EPP: "Pequena empresa", DEMAIS: "Demais portes" },
  ],
  ifoodOpen: ["ifood", "iFood · restaurantes", { "": "Todos", open: "Abertos agora" }],
  mercadoSort: [
    "mercadolivre",
    "Mercado Livre · ordem",
    { "": "Relevância", price_asc: "Menor preço", price_desc: "Maior preço" },
  ],
  olxAge: [
    "olx",
    "OLX · anúncios",
    { "": "Qualquer data", week: "Últimos 7 dias", month: "Últimos 30 dias" },
  ],
  threadsRequests: [
    "threads",
    "Threads · publicações",
    { "": "Todas", requests: "Somente pedidos de indicação" },
  ],
  xLang: [
    "x",
    "X · idioma",
    { "": "Todos os idiomas", pt: "Português", en: "Inglês", es: "Espanhol" },
  ],
  redditAge: [
    "reddit",
    "Reddit · publicações",
    { "": "Qualquer data", day: "Último dia", week: "Última semana", month: "Último mês" },
  ],
  adsMedia: [
    "meta_ads",
    "Meta · mídia no Brasil",
    { "": "Todos os formatos", image: "Imagens", video: "Vídeos" },
  ],
  jobAge: [
    "linkedin_jobs",
    "LinkedIn · vagas",
    { "": "Qualquer data", "24h": "Últimas 24 horas", week: "Última semana", month: "Último mês" },
  ],
  workType: [
    "linkedin_jobs",
    "LinkedIn · modalidade",
    { "": "Todas as modalidades", remote: "Remota", hybrid: "Híbrida", "on-site": "Presencial" },
  ],
} as const satisfies Record<string, readonly [ProspectSource, string, Record<string, string>]>;

export type SourceFilters = {
  [K in keyof typeof sourceFilters]?: Exclude<keyof (typeof sourceFilters)[K][2], "">;
} & { cnae?: string };
const states = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "),
);

export function brazilLocation(location: string) {
  const parts = location.trim().match(/^(?:(.+?)\s*[,/\-]\s*)?([a-zA-Z]{2})$/);
  const uf = parts?.[2]?.toUpperCase();
  if (uf && states.has(uf)) return { uf, city: parts?.[1]?.trim() };
}

export function sourceIssue(
  selected: ProspectSource[],
  query: string,
  location: string,
  filters: SourceFilters,
) {
  if (selected.includes("ifood") && !location.trim())
    return "Informe uma cidade ou endereço para pesquisar no iFood.";
  if (
    (selected.includes("cnpj") || selected.includes("olx")) &&
    location.trim() &&
    !brazilLocation(location)
  )
    return "Para CNPJ ou OLX, informe a UF ou use o formato Cidade, UF. Deixe vazio para todo o Brasil.";
  if (
    ((selected.includes("instagram") &&
      (filters.instagram === "posts" || filters.instagram === "reels")) ||
      (selected.includes("tiktok") && filters.tiktok === "hashtags")) &&
    !/^#?[\p{L}\p{N}_]+$/u.test(query.trim())
  )
    return "Para pesquisar por hashtag, use um único termo sem espaços.";
  return "";
}
