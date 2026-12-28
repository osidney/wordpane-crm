import { z } from "zod";
import {
  brazilLocation,
  sourceFilters,
  sourceIssue,
  type SourceFilters,
} from "@/lib/prospect-source-options";
import { destinationFields } from "./destination-schema";
import { web, platform, profileUrl } from "./apify-public-urls";
export { normalizeDiscovery } from "./apify-discovery";

// Enrichment matches previously identified companies and has its own narrower list.
export const enrichmentSource = z.enum([
  "maps",
  "linkedin",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "website",
]);
export const source = z.enum([
  ...enrichmentSource.options,
  "cnpj",
  "bing",
  "ifood",
  "mercadolivre",
  "olx",
  "threads",
  "x",
  "pinterest",
  "reddit",
  "meta_ads",
  "linkedin_jobs",
]);
const filters = z
  .record(z.string().max(32), z.string().min(1).max(40))
  .refine((values) =>
    Object.entries(values).every(([key, value]) => {
      if (key === "cnae") return /^\d{2,7}$/.test(value);
      return (
        Object.hasOwn(sourceFilters, key) &&
        Object.hasOwn(sourceFilters[key as keyof typeof sourceFilters][2], value)
      );
    }),
  )
  .transform((values) => values as SourceFilters);
export type Source = z.infer<typeof source>;
export const searchSpec = z.object({
  ...destinationFields,
  filters: filters.optional(),
  collectOnly: z.boolean().optional(),
  requestId: z.uuid(),
  approvedChargeUsd: z.number().min(0.5).max(10).optional(),
  query: z.string().trim().min(2).max(160),
  location: z.string().trim().max(160).default(""),
  service: z.string().trim().min(2).max(160),
  sources: z
    .array(source)
    .min(1)
    .max(source.options.length)
    .transform((a) => [...new Set(a)]),
  urls: z.array(z.url().max(700)).max(100).default([]),
  limit: z.number().int().min(1).max(100),
  specialist: z
    .object({
      id: z.string().trim().min(1).max(160),
      revision: z.number().int().positive(),
      enrichSites: z.boolean().optional(),
      ownerId: z.string().trim().min(1).max(160),
    })
    .optional(),
  mode: z.enum(["task", "review", "auto"]).default("task"),
  cadence: z.enum(["once", "weekly", "monthly"]).default("once"),
  consent: z.literal(true),
  authorizeMission: z.literal(true).optional(),
});
export type SearchSpec = z.infer<typeof searchSpec>;
// Only public post/video permalinks are accepted for comment collection.
// Rebuild the URL to avoid forwarding tracking strings to the provider.
function target(kind: Source, link: string, spec: SearchSpec) {
  const u = new URL(link);
  const f = spec.filters;
  if (kind === "website") return !platform(link) ? link : undefined;
  if (platform(link) !== kind) return;
  if (kind === "instagram" && f?.instagram === "comments") {
    const code = u.pathname.match(/^\/(p|reel)\/([\w-]+)\/?$/);
    if (code) return "https://www.instagram.com/" + code[1] + "/" + code[2] + "/";
    return;
  }
  if (kind === "youtube" && f?.youtube === "comments") {
    const code =
      u.hostname === "youtu.be"
        ? u.pathname.slice(1)
        : u.pathname === "/watch"
          ? u.searchParams.get("v")
          : u.pathname.match(/^\/shorts\/([\w-]+)\/?$/)?.[1];
    if (code && /^[\w-]{11}$/.test(code)) return "https://www.youtube.com/watch?v=" + code;
    return;
  }
  if (
    (kind === "instagram" && f?.instagram) ||
    (kind === "facebook" && f?.facebook) ||
    (kind === "tiktok" && f?.tiktok) ||
    (kind === "linkedin" && f?.linkedinSize)
  )
    return;
  return enrichmentSource.safeParse(kind).success && profileUrl(kind, link) ? link : undefined;
}

export function buildActor(kind: Source, spec: SearchSpec) {
  const { query, location, limit, filters: f = {} } = spec;
  const valid = spec.urls.map(web).filter((u): u is string => !!u);
  const urls = [
    ...new Set(valid.map((link) => target(kind, link, spec)).filter((u): u is string => !!u)),
  ].slice(0, spec.limit);
  const startUrls = urls.map((url) => ({ url }));
  const term = [spec.query, spec.location].filter(Boolean).join(" ");
  switch (kind) {
    case "maps":
      return {
        actor: "compass~crawler-google-places",
        input: {
          searchStringsArray: [spec.query],
          ...(spec.location ? { locationQuery: spec.location } : {}),
          language: "pt-BR",
          maxCrawledPlacesPerSearch: spec.limit,
          ...(f.mapsSite && { website: f.mapsSite }),
          ...(f.mapsStars && { placeMinimumStars: f.mapsStars }),
          maxReviews: 0,
          maxImages: 0,
        },
      };
    case "linkedin":
      return urls.length
        ? { actor: "harvestapi~linkedin-company", input: { companies: urls } }
        : {
            actor: "harvestapi~linkedin-company-search",
            input: {
              searchQuery: spec.query,
              ...(f.linkedinSize && { companySize: [f.linkedinSize] }),
              ...(spec.location ? { locations: [spec.location] } : {}),
              maxItems: spec.limit,
            },
          };
    case "instagram":
      if (f.instagram === "comments")
        return {
          actor: "apify~instagram-comment-scraper",
          input: { directUrls: urls, resultsLimit: limit, includeNestedComments: false },
        };
      if (f.instagram)
        return {
          actor: "apify~instagram-hashtag-scraper",
          input: {
            hashtags: [query.replace(/^#/, "")],
            resultsType: f.instagram,
            resultsLimit: limit,
          },
        };
      return urls.length
        ? {
            actor: "apify~instagram-profile-scraper",
            input: {
              usernames: urls.map((u) => new URL(u).pathname.split("/")[1]),
            },
          }
        : {
            actor: "apify~instagram-search-scraper",
            input: {
              search: term.replace(/[^\p{L}\p{N} ]/gu, " ").trim(),
              searchType: "user",
              searchLimit: spec.limit,
            },
          };
    case "facebook":
      return urls.length
        ? { actor: "apify~facebook-pages-scraper", input: { startUrls } }
        : {
            actor: "apify~facebook-search-scraper",
            input: {
              categories: [spec.query],
              ...(spec.location ? { locations: [spec.location] } : {}),
              searchType: f.facebook ?? "pages",
              resultsLimit: spec.limit,
            },
          };
    case "youtube":
      if (f.youtube === "comments")
        return {
          actor: "streamers~youtube-comments-scraper",
          input: { startUrls, maxComments: limit, sortCommentsBy: "NEWEST_FIRST" },
        };
      return {
        actor: "streamers~youtube-scraper",
        input: {
          ...(urls.length ? { startUrls } : { searchQueries: [term] }),
          maxResults: spec.limit,
          maxResultsShorts: 0,
          maxResultStreams: 0,
        },
      };
    case "tiktok":
      return {
        actor: "clockworks~tiktok-scraper",
        input: {
          ...(urls.length
            ? {
                profiles: urls.map((u) => new URL(u).pathname.split("/")[1]!.slice(1)),
              }
            : f.tiktok === "hashtags"
              ? { hashtags: [query.replace(/^#/, "")] }
              : {
                  searchQueries: [term],
                  searchSection: f.tiktok === "videos" ? "/video" : "/user",
                  maxProfilesPerQuery: spec.limit,
                }),
          resultsPerPage: urls.length ? 1 : spec.limit,
          shouldDownloadVideos: false,
        },
      };
    case "cnpj": {
      const region = brazilLocation(location);
      const code = f.cnae ?? (/^[0-9./-]+$/.test(query) ? query.replace(/\D/g, "") : "");
      return {
        actor: "gazidev~brazil-cnpj-leads",
        input: {
          ...(/^\d{2,7}$/.test(code) ? { cnaeCodes: [code] } : { cnaeSearch: query }),
          ...(region?.city
            ? { municipalities: [region.city + "/" + region.uf] }
            : region
              ? { states: [region.uf] }
              : {}),
          ...(f.cnpjDate && { openedAfter: f.cnpjDate }),
          ...(f.cnpjSize && { porte: [f.cnpjSize] }),
          status: ["ATIVA"],
          includePartners: false,
          maxItems: limit,
        },
      };
    }
    case "bing":
      return { actor: "piotrv1001~bing-maps-scraper", input: { search: term, maxResults: limit } };
    case "ifood":
      return {
        actor: "themineworks~ifood-scraper",
        input: {
          locations: [location],
          searchQueries: [query],
          maxRestaurantsPerSearch: limit,
          includeMenu: false,
          restaurantsOnly: true,
          openOnly: f.ifoodOpen === "open",
        },
      };
    case "mercadolivre":
      return {
        actor: "karamelo~mercadolivre-scraper-brasil-portugues",
        input: {
          keyword: query,
          maxPages: Math.ceil(limit / 50),
          sort: f.mercadoSort ?? "relevance",
          promoted: false,
        },
      };
    case "olx": {
      const state = brazilLocation(location)?.uf;
      return {
        actor: "dadocerto~olx-brasil-scraper",
        input: {
          searchQueries: [query],
          sellerType: "business",
          enrichDetails: true,
          ...(state && { state }),
          ...(f.olxAge && { publishedWithinDays: f.olxAge === "week" ? 7 : 30 }),
          maxResults: limit,
        },
      };
    }
    case "threads":
      return {
        actor: "nexuscortex~threads-search-scraper",
        input: {
          searchQueries: [term],
          sort: "recent",
          maxItems: limit,
          maxPostsPerQuery: limit,
          enrichProfiles: false,
          extractContacts: false,
          broadenEmptyQueries: false,
          onlyRequests: f.threadsRequests === "requests",
        },
      };
    case "x":
      return {
        actor: "apidojo~tweet-scraper",
        input: {
          searchTerms: [term],
          sort: "Latest",
          maxItems: limit,
          ...(f.xLang && { tweetLanguage: f.xLang }),
        },
      };
    case "pinterest":
      return {
        actor: "scrapefy~pinterest-scraper",
        input: { searchQueries: [term], maxItems: limit },
      };
    case "reddit":
      return {
        actor: "shelfscan~reddit-search-scraper",
        input: {
          queries: [term],
          sort: "new",
          timeframe: f.redditAge ?? "all",
          maxPostsPerQuery: limit,
          includeText: true,
        },
      };
    case "meta_ads":
      return {
        actor: "socialscrapers~facebook-ads-library-scraper",
        input: {
          searchTerms: [query],
          activeStatus: "active",
          country: "BR",
          mediaType: f.adsMedia ?? "all",
          maxAds: limit,
          includeAdDetails: false,
        },
      };
    case "linkedin_jobs":
      return {
        actor: "tagadanar~linkedin-jobs-scraper",
        input: {
          keywords: [query],
          ...(location && { location: [location] }),
          postedSince: f.jobAge ?? "any",
          workType: f.workType ?? "any",
          sortBy: "recent",
          maxResults: limit,
          scrapeDetails: false,
        },
      };
    case "website":
      return urls.length
        ? {
            actor: "vdrmota~contact-info-scraper",
            input: {
              startUrls,
              proxyConfig: { useApifyProxy: true },
              maxDepth: 1,
              maxRequestsPerStartUrl: 3,
              mergeContacts: true,
            },
          }
        : {
            actor: "apify~google-search-scraper",
            input: {
              queries: term,
              countryCode: "br",
              languageCode: "pt-BR",
              maxPagesPerQuery: Math.ceil(spec.limit / 10),
            },
          };
  }
}
export function invalidTarget(spec: SearchSpec) {
  if (spec.collectOnly && (spec.mode !== "task" || spec.specialist || spec.autoDeal)) return true;
  if (sourceIssue(spec.sources, spec.query, spec.location, spec.filters ?? {})) return true;
  for (const network of ["instagram", "youtube"] as const) {
    if (
      spec.filters?.[network] === "comments" &&
      spec.sources.includes(network) &&
      !spec.urls.some((raw) => {
        const link = web(raw);
        return link && target(network, link, spec);
      })
    )
      return true;
  }
  if (spec.mode === "auto" && spec.specialist && !spec.authorizeMission) return true;
  // Enrichment accepts only sites discovered by the other sources.
  if (
    spec.specialist?.enrichSites &&
    (!spec.sources.includes("website") || spec.sources.length < 2 || spec.mode === "task")
  )
    return true;
  return spec.urls.some((raw) => {
    const url = web(raw);
    return (
      !url ||
      !spec.sources.some(
        (s) => (s !== "website" || !spec.specialist?.enrichSites) && !!target(s, url, spec),
      )
    );
  });
}
