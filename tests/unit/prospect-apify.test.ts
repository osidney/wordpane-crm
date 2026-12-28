import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildActor,
  invalidTarget,
  normalizeDiscovery,
  searchSpec,
  source,
} from "@/server/prospecting/apify-actors";
import {
  ApifyHttpError,
  checkPricing,
  launchRun,
} from "@/server/prospecting/apify-worker";

const spec = searchSpec.parse({
  requestId: "d54ce8e9-bef0-49c8-b3cc-c69bde651eaf",
  query: "Padarias",
  location: "Curitiba",
  service: "Hospedagem",
  sources: ["maps"],
  limit: 5,
  consent: true,
});
afterEach(() => vi.unstubAllGlobals());
describe("Coleta de oportunidades com Apify", () => {
  it("limita o enriquecimento automático a sites das empresas descobertas", () => {
    const job = searchSpec.parse({
      ...spec,
      mode: "review",
      sources: ["maps", "website", "website"],
      specialist: {
        id: "sdr",
        ownerId: "vendedor",
        revision: 1,
        enrichSites: true,
      },
    });
    expect(job.sources).toEqual(["maps", "website"]);
    expect(invalidTarget(job)).toBe(false);
    expect(invalidTarget({ ...job, sources: ["maps"] })).toBe(true);
    expect(invalidTarget({ ...job, sources: ["website"] })).toBe(true);
    expect(invalidTarget({ ...job, urls: ["https://site.com.br/"] })).toBe(
      true,
    );
    expect(invalidTarget({ ...job, mode: "auto" })).toBe(true);
  });
  it("exige aceite e limita o volume por fonte", () => {
    expect(searchSpec.safeParse({ ...spec, consent: false }).success).toBe(
      false,
    );
    expect(searchSpec.safeParse({ ...spec, limit: 101 }).success).toBe(false);
  });
  it("seleciona o Actor nativo de cada rede e o de perfis para URLs fornecidas", () => {
    expect(source.options.map((s) => buildActor(s, spec).actor)).toEqual([
      "compass~crawler-google-places",
      "harvestapi~linkedin-company-search",
      "apify~instagram-search-scraper",
      "apify~facebook-search-scraper",
      "clockworks~tiktok-scraper",
      "streamers~youtube-scraper",
      "apify~google-search-scraper",
      "gazidev~brazil-cnpj-leads",
      "piotrv1001~bing-maps-scraper",
      "themineworks~ifood-scraper",
      "karamelo~mercadolivre-scraper-brasil-portugues",
      "dadocerto~olx-brasil-scraper",
      "nexuscortex~threads-search-scraper",
      "apidojo~tweet-scraper",
      "scrapefy~pinterest-scraper",
      "shelfscan~reddit-search-scraper",
      "socialscrapers~facebook-ads-library-scraper",
      "tagadanar~linkedin-jobs-scraper",
    ]);
    expect(
      buildActor("instagram", {
        ...spec,
        urls: ["https://www.instagram.com/padaria/"],
      }).input,
    ).toEqual({ usernames: ["padaria"] });
    expect(
      buildActor("website", { ...spec, urls: ["https://site.com.br/"] }).actor,
    ).toBe("vdrmota~contact-info-scraper");
  });
  it("valida alvos públicos e URLs compatíveis com as fontes selecionadas", () => {
    for (const url of [
      "http://127.1",
      "http://[::1]",
      "http://metadata.internal",
      "https://name:pass@site.com",
      "http://empresa.localhost/",
    ])
      expect(
        invalidTarget({ ...spec, sources: ["website"], urls: [url] }),
      ).toBe(true);
    expect(
      invalidTarget({
        ...spec,
        sources: ["linkedin"],
        urls: ["https://www.linkedin.com/in/pessoa"],
      }),
    ).toBe(true);
    expect(
      invalidTarget({
        ...spec,
        sources: ["facebook"],
        urls: ["https://www.facebook.com/loja"],
      }),
    ).toBe(false);
  });
  it("deduplica por estabelecimento preservando filiais e dados de origem", () => {
    const r = {
      title: "Loja",
      placeId: "1",
      address: "Rua A",
      url: "https://maps.google.com/p/1",
      website: "https://loja.com",
      description: "Padaria",
      phone: "+55 41 99999-9999",
    };
    const data = normalizeDiscovery(
      "maps",
      [
        r,
        r,
        {
          ...r,
          placeId: "2",
          address: "Rua B",
          url: "https://maps.google.com/p/2",
        },
      ],
      8,
    );
    expect(data.map((x) => x.externalId)).toEqual(["maps:1", "maps:2"]);
    expect(data[0]?.evidence[0]?.label).toContain("Padaria");
    expect(
      normalizeDiscovery(
        "youtube",
        [
          {
            channelName: "Loja",
            channelId: "UC_Canal",
            url: "https://youtube.com/watch?v=123",
          },
        ],
        1,
      )[0]?.profiles[0]?.url,
    ).toBe("https://www.youtube.com/channel/UC_Canal");
  });
  it("preserva a fonte dos resultados orgânicos e descarta registros sem evidência", () => {
    const results = normalizeDiscovery(
      "website",
      [
        {
          organicResults: [
            { title: "A", url: "https://loja.com.br/?utm_campaign=x" },
            { title: "A", url: "https://loja.com.br/" },
            { title: "Sem link" },
          ],
        },
      ],
      5,
    );
    expect(results).toHaveLength(1);
    expect(results[0]?.website).toBe("https://loja.com.br/");
  });
  it("bloqueia custos sem teto confirmado e valida o preço por resultado", () => {
    const base = {
      startedAt: "2020-01-01T00:00:00Z",
      pricingModel: "PAY_PER_EVENT",
    };
    expect(checkPricing([base], 0.5, 20)).toBeNull();
    expect(
      checkPricing([{ ...base, isPPEPlatformUsagePaidByUser: true }], 0.5, 20),
    ).not.toBeNull();
    expect(
      checkPricing([{ ...base, minimalMaxTotalChargeUsd: 1 }], 0.5, 20),
    ).not.toBeNull();
    const unit = {
      ...base,
      pricingModel: "PRICE_PER_DATASET_ITEM",
      pricePerUnitUsd: 0.04,
    };
    expect(checkPricing([unit], 0.5, 20)).not.toBeNull();
    expect(checkPricing([unit], 1, 20)).toBeNull();
    expect(
      checkPricing([{ ...base, pricingModel: "FREE" }], 0.5, 20),
    ).not.toBeNull();
  });
  it("envia token no cabeçalho, teto em USD e id de reconciliação ao iniciar", async () => {
    const stub = vi
      .fn()
      .mockResolvedValue(
        Response.json({ data: { id: "remote-1", status: "READY" } }),
      );
    vi.stubGlobal("fetch", stub);
    const run = await launchRun(
      "apify~instagram-profile-scraper",
      { usernames: ["loja"] },
      "test-secret",
      "fixture",
      0.5,
      5,
    );
    expect(run.id).toBe("remote-1");
    const [url, opts] = stub.mock.calls[0]!;
    expect(url).not.toContain("test-secret");
    expect(new URL(url).searchParams.get("maxTotalChargeUsd")).toBe("0.5");
    expect(opts.headers.Authorization).toBe("Bearer test-secret");
    expect(opts.headers["User-Agent"]).toContain("fixture");
  });
  it("não inclui credenciais nem conteúdo bruto nas mensagens de erro", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("sensitive", { status: 403 })),
    );
    await expect(launchRun("x", {}, "secret", "job", 1, 1)).rejects.toEqual(
      new ApifyHttpError(403),
    );
  });
});
