import { isIP } from "node:net";
import { z } from "zod";

export const source = z.enum([
  "maps",
  "linkedin",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "website",
]);
export type Source = z.infer<typeof source>;
export const searchSpec = z.object({
  requestId: z.uuid(),
  approvedChargeUsd: z.number().min(0.5).max(10).optional(),
  query: z.string().trim().min(2).max(160),
  location: z.string().trim().max(160).default(""),
  service: z.string().trim().min(2).max(160),
  sources: z
    .array(source)
    .min(1)
    .max(7)
    .transform((a) => [...new Set(a)]),
  urls: z.array(z.url().max(700)).max(100).default([]),
  limit: z.number().int().min(1).max(100),
  specialist: z.object({
    id: z.string().trim().min(1).max(160),
    revision: z.number().int().positive(),
    enrichSites: z.boolean().optional(),
    ownerId: z.string().trim().min(1).max(160),
  }).optional(),
  mode: z.enum(["task", "review", "auto"]).default("task"),
  cadence: z.enum(["once", "weekly", "monthly"]).default("once"),
  consent: z.literal(true),
  authorizeMission: z.literal(true).optional(),
});
export type SearchSpec = z.infer<typeof searchSpec>;
const domains: Record<string, string> = {
  instagram: "instagram.com",
  linkedin: "linkedin.com",
  facebook: "facebook.com",
  tiktok: "tiktok.com",
  youtube: "youtube.com",
};

function web(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw || raw.length > 1000) return;
  try {
    const u = new URL(raw);
    const h = u.hostname.toLowerCase();
    if (
      !["https:", "http:"].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.port ||
      isIP(h.replace(/^\[|\]$/g, "")) ||
      !h.includes(".") ||
      /\.(local|internal|localhost|test|invalid|example|onion)$/.test(h)
    )
      return;
    u.hash = "";
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return;
  }
}
function platform(url: string) {
  const h = new URL(url).hostname;
  return Object.keys(domains).find(
    (k) => h === domains[k] || h.endsWith("." + domains[k]),
  );
}
function profileUrl(source: Source, url: string) {
  if (platform(url) !== source) return false;
  const path = new URL(url).pathname;
  switch (source) {
    case "linkedin":
      return /^\/company\/[\w%-]+\/?$/i.test(path);
    case "instagram":
      return (
        /^\/[\w.]+\/?$/.test(path) &&
        !/^\/(p|reel|explore|stories|accounts)\/?$/i.test(path)
      );
    case "facebook":
      return (
        /^\/(?:[\w.%-]+\/?|people\/[\w.%-]+\/\d+\/?)$/.test(path) &&
        !/^\/(?:watch|groups|reels|share|marketplace|events)\/?$/i.test(path)
      );
    case "tiktok":
      return /^\/@[\w.%-]+\/?$/.test(path);
    case "youtube":
      return /^\/(?:@[\w.%-]+|(?:channel|user|c)\/[\w.%-]+)\/?$/.test(path);
    default:
      return false;
  }
}
export function buildActor(kind: Source, spec: SearchSpec) {
  const valid = spec.urls.map(web).filter((u): u is string => !!u);
  const urls = valid
    .filter((u) => (kind === "website" ? !platform(u) : profileUrl(kind, u)))
    .slice(0, spec.limit);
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
              ...(spec.location ? { locations: [spec.location] } : {}),
              maxItems: spec.limit,
            },
          };
    case "instagram":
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
              searchType: "pages",
              resultsLimit: spec.limit,
            },
          };
    case "youtube":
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
                profiles: urls.map((u) =>
                  new URL(u).pathname.split("/")[1]!.slice(1),
                ),
              }
            : {
                searchQueries: [term],
                searchSection: "/user",
                maxProfilesPerQuery: spec.limit,
              }),
          resultsPerPage: urls.length ? 1 : spec.limit,
          shouldDownloadVideos: false,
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
  if (spec.mode === "auto" && spec.specialist && !spec.authorizeMission) return true;
  // Enrichment accepts only sites discovered by the other sources.
  if (spec.specialist?.enrichSites && (!spec.sources.includes("website") ||
      spec.sources.length < 2 || spec.mode === "task")) return true;
  return spec.urls.some((raw) => {
    const url = web(raw);
    return (
      !url ||
      !spec.sources.some((s) =>
        s === "website" ? !spec.specialist?.enrichSites && !platform(url) : profileUrl(s, url),
      )
    );
  });
}

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {};
function first(...xs: unknown[]): string | undefined {
  for (const x of xs)
    if (typeof x === "string" && x.trim()) return x.trim().slice(0, 700);
}
function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .map((v) => first(v, obj(v).url, obj(v).value))
    .filter((s): s is string => !!s);
}

export function normalizeDiscovery(
  kind: Source,
  rows: unknown[],
  limit: number,
) {
  const results = [];
  const seen = new Set<string>();
  for (const raw of rows) {
    const row = obj(raw);
    const subrows =
      kind === "website" && Array.isArray(row.organicResults)
        ? row.organicResults
        : [row];
    for (const item of subrows) {
      const r = obj(item),
        author = obj(r.authorMeta),
        business = obj(r.businessAddress),
        headquarters = obj(r.headquarters);
      const username = first(r.username, r.userName, author.name);
      const candidate = first(
        r.linkedinUrl,
        r.facebookUrl,
        r.channelUrl,
        r.channelURL,
        author.profileUrl,
        r.profileUrl,
        r.url,
        r.pageUrl,
        r.inputUrl,
        r.originalStartUrl,
        r.startUrl,
        r.domainUrl,
        r.website,
      );
      const youtubeChannel =
        kind === "youtube" &&
        typeof r.channelId === "string" &&
        /^[\w-]{1,100}$/.test(r.channelId)
          ? "https://www.youtube.com/channel/" + r.channelId
          : undefined;
      const inferred =
        username && (kind === "instagram" || kind === "tiktok")
          ? "https://www." +
            domains[kind] +
            "/" +
            (kind === "tiktok" ? "@" : "") +
            encodeURIComponent(username)
          : undefined;
      const proof =
        kind === "maps"
          ? web(r.url) || web(r.website)
          : web(inferred) || web(youtubeChannel) || web(candidate);
      const profiles: { platform: string; url: string }[] = [];
      function addProfile(value: unknown) {
        const url = web(value);
        if (!url) return;
        const site = platform(url);
        if (
          site &&
          profileUrl(site as Source, url) &&
          !profiles.some((p) => p.url === url)
        )
          profiles.push({ platform: site, url });
      }
      [
        proof,
        r.instagram,
        r.facebook,
        r.linkedin,
        r.tiktok,
        r.youtube,
        ...strings(r.instagrams),
        ...strings(r.facebooks),
        ...strings(r.linkedIns),
        ...strings(r.tiktoks),
        ...strings(r.youtubes),
      ].forEach(addProfile);
      const rawWebsite = first(
        r.website,
        r.websiteUrl,
        r.companyWebsite,
        r.externalUrl,
        r.external_url,
        ...strings(r.websites),
        ...(Array.isArray(r.externalUrls)
          ? r.externalUrls.map((v) => obj(v).url)
          : []),
        kind === "website" ? proof : undefined,
      );
      const website = web(rawWebsite);
      const addr = first(
        r.address,
        r.street,
        r.fullAddress,
        business.street,
        headquarters.line1,
      );
      const name = first(
        kind === "youtube" ? r.channelName : undefined,
        author.nickName,
        r.fullName,
        r.companyName,
        r.pageName,
        r.name,
        kind !== "youtube" && kind !== "tiktok" ? r.title : undefined,
        username,
        kind === "website" && website ? new URL(website).hostname : undefined,
      );
      if (!name || (!proof && !website && !profiles.length)) continue;
      const email = strings(r.emails)
        .concat(strings(r.email), strings(r.businessEmail))
        .find((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s));
      const phone = first(
        r.phoneUnformatted,
        r.phone,
        r.phoneNumber,
        ...strings(r.phonesUncertain),
        ...strings(r.phones),
      );
      const externalId = first(
        r.placeId,
        r.companyId,
        kind === "youtube" ? r.channelId : undefined,
        r.pageId,
      );
      const id = externalId || profiles[0]?.url || proof || website;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      results.push({
        name,
        externalId: kind + ":" + id,
        website: website && !platform(website) ? website : undefined,
        address: addr,
        city: first(r.city, business.city, headquarters.city),
        state: first(r.state, business.state, headquarters.geographicArea),
        category: first(r.categoryName, r.industry),
        email,
        phone,
        profiles,
        evidence: proof
          ? [
              {
                url: proof,
                label: [
                  kind === "maps"
                    ? "Google Maps"
                    : kind === "website"
                      ? "Site"
                      : kind,
                  first(
                    r.description,
                    r.biography,
                    r.about,
                    r.subtitle,
                    obj(r.authorMeta).signature,
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ")
                  .slice(0, 500),
              },
            ]
          : [],
      });
      if (results.length >= limit) return results;
    }
  }
  return results;
}
