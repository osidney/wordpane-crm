import { describe, expect, it } from "vitest";
import {
  sourceGroups,
  sources,
  sourceFilters,
  type ProspectSource,
} from "@/lib/prospect-source-options";
import {
  buildActor,
  enrichmentSource,
  invalidTarget,
  normalizeDiscovery,
  searchSpec,
  source,
} from "@/server/prospecting/apify-actors";
import { evidenceSchema, profilesSchema } from "@/server/prospecting/company-model";

const spec = searchSpec.parse({
  requestId: "d54ce8e9-bef0-49c8-b3cc-c69bde651eaf",
  query: "Padarias",
  location: "Curitiba, PR",
  service: "Site",
  sources: source.options,
  limit: 5,
  consent: true,
  collectOnly: true,
});

describe("Extrator de leads", () => {
  it("mantém a integração entre o catálogo e a API sem ampliar o enriquecimento individual", () => {
    expect(Object.values(sourceGroups).flat().sort()).toEqual([...source.options].sort());
    expect(Object.keys(sources).sort()).toEqual([...source.options].sort());
    expect(enrichmentSource.options).toHaveLength(7);
    expect(enrichmentSource.safeParse("meta_ads").success).toBe(false);
    expect(invalidTarget(spec)).toBe(false);
    expect(searchSpec.parse({ ...spec, collectOnly: undefined }).collectOnly).toBeUndefined();
    expect(invalidTarget({ ...spec, mode: "review" })).toBe(true);
    expect(invalidTarget({ ...spec, mode: "auto" })).toBe(true);
    expect(
      invalidTarget({ ...spec, autoDeal: { funnelId: "a", stageId: "b", confirmed: true } }),
    ).toBe(true);
    expect(invalidTarget({ ...spec, specialist: { id: "a", revision: 1, ownerId: "user" } })).toBe(
      true,
    );
  });

  it("aceita apenas opções de coleta conhecidas e não repassa configurações livres a terceiros", () => {
    for (const [key, [, , choices]] of Object.entries(sourceFilters)) {
      for (const value of Object.keys(choices).filter(Boolean))
        expect(searchSpec.safeParse({ ...spec, filters: { [key]: value } }).success).toBe(true);
    }
    for (const filters of [
      { includePartners: "yes" },
      { cnae: "12345678" },
      { instagram: "followers" },
      { xLang: "invalid" },
      { toString: "constructor" },
    ])
      expect(searchSpec.safeParse({ ...spec, filters }).success).toBe(false);
  });

  it("aplica CNAE, data de abertura e região sem coletar nomes de sócios", () => {
    const test = searchSpec.parse({
      ...spec,
      filters: { cnae: "8630504", cnpjDate: "1 month", cnpjSize: "ME" },
    });
    expect(buildActor("cnpj", test).input).toEqual({
      cnaeCodes: ["8630504"],
      municipalities: ["Curitiba/PR"],
      status: ["ATIVA"],
      maxItems: 5,
      openedAfter: "1 month",
      porte: ["ME"],
      includePartners: false,
    });
    expect(buildActor("cnpj", { ...spec, location: "sp" }).input).toMatchObject({
      states: ["SP"],
      cnaeSearch: "Padarias",
    });
    expect(invalidTarget({ ...spec, location: "Curitiba" })).toBe(true);
    expect(invalidTarget({ ...spec, location: "", sources: ["ifood"] })).toBe(true);
    expect(invalidTarget({ ...spec, location: "", sources: ["cnpj"] })).toBe(false);
  });

  it("respeita filtros por fonte, incluindo anúncios comerciais e vagas recentes", () => {
    const test = searchSpec.parse({
      ...spec,
      filters: {
        mapsSite: "withoutWebsite",
        mapsStars: "four",
        linkedinSize: "11-50",
        jobAge: "week",
        workType: "remote",
        olxAge: "month",
        adsMedia: "video",
        threadsRequests: "requests",
        xLang: "pt",
        ifoodOpen: "open",
        mercadoSort: "price_asc",
        redditAge: "week",
      },
    });
    const run = (k: ProspectSource) => buildActor(k, test).input;
    expect(run("maps")).toMatchObject({ website: "withoutWebsite", placeMinimumStars: "four" });
    expect(run("linkedin")).toMatchObject({ companySize: ["11-50"] });
    expect(run("linkedin_jobs")).toMatchObject({
      postedSince: "week",
      workType: "remote",
      location: ["Curitiba, PR"],
      maxResults: 5,
    });
    expect(run("meta_ads")).toMatchObject({
      activeStatus: "active",
      country: "BR",
      mediaType: "video",
      maxAds: 5,
    });
    expect(run("olx")).toMatchObject({
      state: "PR",
      sellerType: "business",
      publishedWithinDays: 30,
      maxResults: 5,
    });
    expect(run("mercadolivre")).toMatchObject({ keyword: "Padarias", sort: "price_asc" });
    expect(run("ifood")).toMatchObject({
      locations: ["Curitiba, PR"],
      restaurantsOnly: true,
      includeMenu: false,
      openOnly: true,
      maxRestaurantsPerSearch: 5,
    });
    expect(run("threads")).toMatchObject({
      onlyRequests: true,
      enrichProfiles: false,
      extractContacts: false,
      maxItems: 5,
    });
    expect(run("x")).toMatchObject({ tweetLanguage: "pt", maxItems: 5 });
    expect(run("reddit")).toMatchObject({ timeframe: "week", maxPostsPerQuery: 5 });
    expect(run("pinterest")).toMatchObject({
      searchQueries: ["Padarias Curitiba, PR"],
      maxItems: 5,
    });
  });

  it("só consulta comentários de links públicos do modo selecionado", () => {
    const test = searchSpec.parse({
      ...spec,
      filters: { instagram: "comments", youtube: "comments" },
      urls: ["https://instagram.com/reel/ABCDE/?igsh=abc", "https://youtu.be/abcdefghijk?si=abc"],
    });
    expect(invalidTarget(test)).toBe(false);
    expect(buildActor("instagram", test)).toMatchObject({
      actor: "apify~instagram-comment-scraper",
      input: {
        directUrls: ["https://www.instagram.com/reel/ABCDE/"],
        resultsLimit: 5,
        includeNestedComments: false,
      },
    });
    expect(buildActor("youtube", test)).toMatchObject({
      actor: "streamers~youtube-comments-scraper",
      input: {
        startUrls: [{ url: "https://www.youtube.com/watch?v=abcdefghijk" }],
        maxComments: 5,
      },
    });
    expect(invalidTarget({ ...test, urls: [test.urls[0]!] })).toBe(true);
    expect(
      buildActor("instagram", {
        ...test,
        urls: [...test.urls, "https://www.instagram.com/reel/ABCDE/"],
      }).input,
    ).toMatchObject({ directUrls: ["https://www.instagram.com/reel/ABCDE/"] });
    for (const url of [
      "https://instagram.com/padaria/",
      "https://instagram.com/direct/inbox/",
      "https://youtu.be/nada",
      "https://site.com/?access_token=abc",
      "http://x.internal./",
    ])
      expect(invalidTarget({ ...test, urls: [...test.urls, url] })).toBe(true);
  });

  it("aceita uma única hashtag e não amplia silenciosamente o alvo", () => {
    const test = searchSpec.parse({
      ...spec,
      query: "#padarias",
      filters: { instagram: "reels", tiktok: "hashtags", facebook: "posts" },
    });
    expect(buildActor("instagram", test).input).toEqual({
      hashtags: ["padarias"],
      resultsType: "reels",
      resultsLimit: 5,
    });
    expect(buildActor("tiktok", test).input).toMatchObject({
      hashtags: ["padarias"],
      shouldDownloadVideos: false,
    });
    expect(buildActor("facebook", test).input).toMatchObject({ searchType: "posts" });
    expect(invalidTarget({ ...test, query: "duas palavras" })).toBe(true);
    expect(invalidTarget({ ...test, urls: ["https://instagram.com/padaria/"] })).toBe(true);
  });
});

const samples: [ProspectSource, Record<string, unknown>, string, string][] = [
  [
    "cnpj",
    {
      cnpj: "11222333000181",
      tradeName: "Padaria",
      companyName: "Padaria Ltda",
      openedDate: "2026-01-05",
      cnaeMain: { description: "Panificação" },
      sourceUrl: "https://minhareceita.org/11222333000181",
      partners: [{ name: "Pessoa privada" }],
    },
    "Padaria",
    "Abertura em 2026-01-05",
  ],
  [
    "bing",
    { placeId: "1", name: "Padaria", address: "Rua A", category: "Padarias" },
    "Padaria",
    "Rua A",
  ],
  [
    "ifood",
    {
      restaurant_id: "abc",
      name: "Restaurante",
      url: "https://www.ifood.com.br/delivery/abc",
      main_category: "Pizza",
    },
    "Restaurante",
    "Pizza",
  ],
  [
    "mercadolivre",
    {
      Vendedor: "Loja",
      vendedorID: 2,
      eTituloProduto: "Capa para celular",
      zProdutoLink: "https://produto.mercadolivre.com.br/abc",
    },
    "Loja",
    "Capa para celular",
  ],
  [
    "olx",
    {
      sellerId: 3,
      sellerName: "Autopeças",
      title: "Peças novas",
      url: "https://pr.olx.com.br/1",
      isProfessional: true,
    },
    "Autopeças",
    "Peças novas",
  ],
  [
    "meta_ads",
    {
      pageId: "4",
      pageName: "Loja",
      pageUrl: "https://facebook.com/loja",
      url: "https://facebook.com/ads/library/?id=1",
      body: "Promoção de Natal",
    },
    "Loja",
    "Promoção de Natal",
  ],
  [
    "linkedin_jobs",
    {
      companyName: "Agência",
      companySlug: "agencia",
      jobUrl: "https://www.linkedin.com/jobs/view/1",
      companyUrl: "https://www.linkedin.com/company/agencia",
      title: "Vendedor",
    },
    "Agência",
    "Vendedor",
  ],
  [
    "threads",
    {
      userId: "5",
      userFullName: "Loja",
      username: "loja",
      url: "https://threads.com/@loja/post/1",
      text: "Preciso de um site",
    },
    "Loja",
    "Preciso de um site",
  ],
  [
    "x",
    {
      author: { id: "6", name: "Agência", userName: "agencia" },
      url: "https://x.com/agencia/status/1",
      text: "Indicação de CRM",
    },
    "Agência",
    "Indicação de CRM",
  ],
  [
    "pinterest",
    {
      pinner: { username: "agencia" },
      url: null,
      link: "https://loja.com/post",
      description: "Ideias para loja",
    },
    "agencia",
    "Ideias para loja",
  ],
  [
    "reddit",
    { author: "criador", url: "https://www.reddit.com/r/cafe/comments/1", title: "Procuro café" },
    "criador",
    "Procuro café",
  ],
  [
    "instagram",
    {
      postUrl: "https://www.instagram.com/p/123/",
      commentUrl: "https://www.instagram.com/p/123/c/2",
      ownerUsername: "loja",
      text: "Preciso de um site",
    },
    "loja",
    "Preciso de um site",
  ],
  [
    "youtube",
    {
      pageUrl: "https://www.youtube.com/watch?v=abcdefghijk",
      cid: "comentario",
      author: "@comprador",
      comment: "Quero comprar",
    },
    "@comprador",
    "Quero comprar",
  ],
  [
    "facebook",
    {
      user: { name: "Comprador", id: 123 },
      url: "https://www.facebook.com/loja/posts/1",
      text: "Estou procurando uma loja",
    },
    "Comprador",
    "Estou procurando uma loja",
  ],
  [
    "tiktok",
    {
      authorMeta: { name: "loja", nickName: "Loja" },
      webVideoUrl: "https://www.tiktok.com/@loja/video/1",
      text: "Vídeo da loja",
    },
    "Loja",
    "Vídeo da loja",
  ],
];

describe("Evidências de descoberta", () => {
  it.each(samples)(
    "normaliza %s sem guardar dados brutos ou inferir permissão",
    (source, row, name, text) => {
      const [result] = normalizeDiscovery(source, [row], 1);
      expect(result?.name).toBe(name);
      expect(result?.externalId.startsWith(source + ":")).toBe(true);
      expect(result?.evidence[0]?.label).toContain(text);
      expect(evidenceSchema.safeParse(result?.evidence).success).toBe(true);
      expect(profilesSchema.safeParse(result?.profiles).success).toBe(true);
      expect(result).not.toHaveProperty("permissions");
      expect(JSON.stringify(result)).not.toContain("Pessoa privada");
    },
  );
  it("une publicações do mesmo perfil sem perder os links e sem misturar anunciantes", () => {
    const post = {
      username: "loja",
      userId: "1",
      url: "https://threads.com/@loja/post/abc",
      text: "Preciso de site",
    };
    const items = normalizeDiscovery(
      "threads",
      [
        post,
        post,
        { ...post, text: "Quero CRM", url: "https://threads.com/@loja/post/xyz" },
        { ...post, userId: "2", username: "outra" },
      ],
      1,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.evidence.map((e) => e.url)).toEqual([
      post.url,
      "https://threads.com/@loja/post/xyz",
    ]);
    expect(normalizeDiscovery("youtube", [samples[12]![1]], 1)[0]?.evidence[0]?.url).toContain(
      "&lc=comentario",
    );
    expect(normalizeDiscovery("instagram", [samples[11]![1]], 1)[0]?.evidence[0]?.url).toBe(
      samples[11]![1].commentUrl,
    );
  });
  it("não cria empresas de contas excluídas, anúncios privados ou propriedades sem fonte", () => {
    expect(
      normalizeDiscovery("reddit", [{ author: "[deleted]", url: "https://reddit.com/post" }], 1),
    ).toEqual([]);
    expect(
      normalizeDiscovery(
        "olx",
        [{ sellerName: "Privado", url: "https://olx.com.br/1", isProfessional: false }],
        1,
      ),
    ).toEqual([]);
    expect(
      normalizeDiscovery(
        "mercadolivre",
        [{ eTituloProduto: "Sem vendedor", zProdutoLink: "https://mercadolivre.com.br/1" }],
        1,
      ),
    ).toEqual([]);
    expect(normalizeDiscovery("threads", [{ username: "loja", text: "Sem link" }], 1)).toEqual([]);
    expect(normalizeDiscovery("instagram", [{ username: "restrito", isPrivate: true }], 1)).toEqual(
      [],
    );
    expect(
      normalizeDiscovery("instagram", [{ ...samples[11]![1], owner: { is_private: true } }], 1),
    ).toEqual([]);
  });
});
