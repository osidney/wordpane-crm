import type { Source } from "./apify-actors";
import type { DiscoveryItem } from "./company-model";
import { web, platform, profileUrl } from "./apify-public-urls";
import { sources } from "@/lib/prospect-source-options";

type Obj = Record<string, unknown>;
const obj = (x: unknown): Obj =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Obj) : {};

function first(...xs: unknown[]): string | undefined {
  for (const x of xs) if (typeof x === "string" && x.trim()) return x.trim().slice(0, 700);
}

function identifier(...xs: unknown[]) {
  return first(
    ...xs.map((x) => (typeof x === "number" && Number.isSafeInteger(x) ? String(x) : x)),
  );
}

function strings(value: unknown): string[] {
  return (Array.isArray(value) ? value.slice(0, 20) : [value])
    .map((v) => first(v, obj(v).url, obj(v).value))
    .filter((s): s is string => !!s);
}

function links(...values: unknown[]) {
  for (const value of values) {
    const url = web(value);
    if (url) return url;
  }
}
function profile(host: string, name: unknown) {
  const user = first(name)?.replace(/^@/, "");
  if (user && /^[\w.-]{1,100}$/.test(user)) return "https://" + host + user;
}
function excerpt(...values: unknown[]) {
  return values
    .map((v) => first(v))
    .filter(Boolean)
    .join(" · ")
    .replace(/\s+/g, " ")
    .slice(0, 500);
}

/**
 * Separate a publisher's identity from the individual post, listing or comment.
 * Do not treat the video's owner as the author of a comment, or a marketplace
 * listing's destination as the official website of the seller.
 */
function publisher(kind: Source, r: Obj) {
  const author = obj(r.author);
  const user = obj(r.user);
  const owner = obj(r.owner);
  const pinner = obj(r.pinner);
  const tiktok = obj(r.authorMeta);
  const cnae = obj(r.cnaeMain);
  const cnpj = first(r.cnpj, r.cnpjFormatted)?.replace(/[.\s/-]/g, "");
  switch (kind) {
    case "cnpj":
      if (!cnpj || !/^\d{14}$/.test(cnpj)) return;
      return {
        name: first(r.tradeName, r.companyName),
        id: cnpj,
        proof: links(r.sourceUrl) ?? "https://minhareceita.org/" + cnpj,
        category: first(cnae.description),
        size: first(r.porte),
        text: excerpt(
          r.openedDate && "Abertura em " + first(r.openedDate),
          cnae.code,
          cnae.description,
          r.porte,
        ),
      };
    case "bing":
      return {
        name: first(r.name, r.title),
        id: identifier(r.placeId),
        proof:
          links(r.url) ??
          (r.name && r.address
            ? "https://www.bing.com/maps?q=" + encodeURIComponent(excerpt(r.name, r.address))
            : undefined),
        text: excerpt(r.category, r.address),
      };
    case "ifood":
      return {
        name: first(r.name),
        id: identifier(r.restaurant_id),
        proof: links(r.url),
        category: first(r.main_category),
        text: excerpt(r.main_category, r.description),
      };
    case "mercadolivre":
      return {
        name: first(r.Vendedor),
        id: identifier(r.vendedorID),
        proof: links(r.zProdutoLink),
        text: excerpt(r.eTituloProduto, r.localizacao),
      };
    case "olx":
      if (r.sellerType === "private" || r.isProfessional === false) return;
      return {
        name: first(r.sellerName),
        id: identifier(r.sellerId),
        proof: links(r.url),
        text: excerpt(r.title, r.priceText, r.description),
      };
    case "linkedin_jobs":
      return {
        name: first(r.companyName),
        id: identifier(r.companySlug),
        proof: links(r.jobUrl),
        account: links(r.companyUrl),
        text: excerpt(r.title, r.location, r.postedDate, r.description),
      };
    case "meta_ads":
      if (r.pageIsDeleted === true || r.isActive === false) return;
      return {
        name: first(r.pageName),
        id: identifier(r.pageId),
        proof: links(r.url),
        account: links(r.pageUrl),
        category: first(...strings(r.pageCategories)),
        text: excerpt(r.title, r.body, r.caption, r.ctaText),
      };
    case "reddit": {
      const name = first(r.author);
      if (!name || /^\[(removed|deleted)\]$/i.test(name)) return;
      return {
        name,
        proof: links(r.url),
        account: profile("www.reddit.com/user/", name),
        text: excerpt(r.title, r.text),
      };
    }
    case "threads":
      return {
        name: first(r.userFullName, r.username),
        id: identifier(r.userId),
        proof: links(r.url),
        account: profile("www.threads.com/@", r.username),
        text: first(r.text),
      };
    case "x":
      return {
        name: first(author.name, author.userName),
        id: identifier(author.id),
        proof: links(r.url, r.twitterUrl),
        account: links(author.url) ?? profile("x.com/", author.userName),
        text: first(r.text),
      };
    case "pinterest": {
      const pin = identifier(r.id, r.pinId);
      return {
        name: first(pinner.fullName, pinner.username),
        id: identifier(pinner.id),
        proof:
          links(r.url) ??
          (pin && /^\d+$/.test(pin) ? "https://www.pinterest.com/pin/" + pin + "/" : links(r.link)),
        account: links(pinner.url) ?? profile("www.pinterest.com/", pinner.username),
        text: excerpt(r.title, r.description),
      };
    }
    case "instagram": {
      const handle = first(r.ownerUsername, owner.username, r.username, r.userName);
      const account = profile("www.instagram.com/", handle);
      return {
        name: first(r.ownerFullName, owner.full_name, r.fullName, r.name, handle),
        account,
        proof: links(r.commentUrl, r.postUrl, r.url, account, r.profileUrl),
        text: first(r.text, r.caption, r.biography, r.description),
      };
    }
    case "youtube": {
      if (r.comment || r.cid) {
        const name = first(r.author);
        const comment = links(r.pageUrl, r.url);
        if (!comment || platform(comment) !== "youtube") return;
        const link = new URL(comment);
        if (first(r.cid)) link.searchParams.set("lc", first(r.cid)!);
        return {
          name,
          proof: link.href,
          text: first(r.comment),
          account: name?.startsWith("@") ? profile("www.youtube.com/@", name) : undefined,
        };
      }
      const account =
        links(r.channelUrl, r.channelURL) ?? profile("www.youtube.com/channel/", r.channelId);
      return {
        name: first(r.channelName, r.name),
        id: identifier(r.channelId),
        account,
        proof: links(r.url, account),
        text: excerpt(r.title, r.description),
      };
    }
    case "tiktok": {
      const handle = first(r.username, r.userName, tiktok.name);
      const account = profile("www.tiktok.com/@", handle) ?? links(tiktok.profileUrl, r.profileUrl);
      return {
        name: first(tiktok.nickName, r.fullName, r.name, handle),
        account,
        proof: links(r.webVideoUrl, r.url, account),
        text: first(r.text, tiktok.signature, r.description),
      };
    }
    case "facebook": {
      const page = obj(r.pageName);
      return {
        name: first(r.authorName, user.name, page.name, r.pageName, r.name, r.title),
        id: identifier(r.authorId, user.id, page.id, r.pageId),
        account: links(user.profileUrl, user.url, r.pageUrl, r.facebookUrl),
        proof: links(r.url, r.pageUrl, r.facebookUrl),
        text: first(r.text, r.caption, r.description, r.intro, r.about, r.bio),
      };
    }
    case "linkedin":
      return {
        name: first(r.companyName, r.name, r.title),
        id: identifier(r.companyId),
        proof: links(r.linkedinUrl, r.url, r.profileUrl, r.inputUrl, r.website),
        text: first(r.description, r.about, r.subtitle),
      };
    case "maps":
      return {
        name: first(r.name, r.title),
        id: identifier(r.placeId),
        proof: links(r.url, r.website),
        text: first(r.description, r.subtitle, r.categoryName),
      };
    case "website": {
      const proof = links(
        r.url,
        r.inputUrl,
        r.originalStartUrl,
        r.startUrl,
        r.domainUrl,
        r.website,
      );
      return {
        name: first(r.name, r.companyName, r.title, proof && new URL(proof).hostname),
        proof,
        text: first(r.description, r.subtitle),
      };
    }
  }
}

type Lead = DiscoveryItem & Required<Pick<DiscoveryItem, "profiles" | "evidence" | "externalId">>;

export function normalizeDiscovery(kind: Source, rows: unknown[], limit: number) {
  const found = new Map<string, Lead>();
  for (const raw of rows) {
    const row = obj(raw);
    const subrows =
      kind === "website" && Array.isArray(row.organicResults) ? row.organicResults : [row];
    for (const item of subrows) {
      const r = obj(item);
      if (
        r.error ||
        r.isPrivate === true ||
        r.is_private === true ||
        obj(r.owner).is_private === true ||
        obj(r.author).protected === true
      )
        continue;
      const source = publisher(kind, r);
      const proof = web(source?.proof);
      if (!source?.name || !proof) continue;
      const profiles: Lead["profiles"] = [];
      function addProfile(value: unknown) {
        const url = web(value);
        if (!url) return;
        const site = platform(url);
        if (site && profileUrl(site as Source, url) && !profiles.some((p) => p.url === url))
          profiles.push({ platform: site, url });
      }
      [
        source.account,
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
      const id = source.id || profiles[0]?.url || proof;
      const evidence = { url: proof, label: excerpt(sources[kind], source.text) };
      const existing = found.get(id);
      if (existing) {
        if (
          existing.evidence.length < 20 &&
          !existing.evidence.some((e) => e.url === proof && e.label === evidence.label)
        )
          existing.evidence.push(evidence);
        continue;
      }
      if (found.size >= limit) continue;
      const business = obj(r.businessAddress);
      const headquarters = obj(r.headquarters);
      // Only collect structured business contacts from company or profile rows.
      // A comment, advertisement or product link does not establish a contact.
      const publicBusiness =
        [
          "website",
          "maps",
          "facebook",
          "linkedin",
          "bing",
          "cnpj",
          "instagram",
          "tiktok",
          "youtube",
        ].includes(kind) &&
        !r.commentUrl &&
        !r.postUrl &&
        !r.cid &&
        !r.postId &&
        !r.ownerUsername &&
        !r.comment &&
        !r.webVideoUrl &&
        !r.authorId &&
        !obj(r.user).id;
      const website = publicBusiness
        ? links(
            r.website,
            r.websiteUrl,
            r.companyWebsite,
            r.externalUrl,
            r.external_url,
            ...strings(r.websites),
            ...strings(r.externalUrls),
            kind === "website" ? proof : undefined,
          )
        : undefined;
      const email = publicBusiness
        ? strings(r.emails)
            .concat(strings(r.email), strings(r.businessEmail))
            .find((s) => s.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))
        : undefined;
      const tax =
        (kind === "cnpj" || kind === "ifood") &&
        first(r.cnpj, r.cnpjFormatted)?.replace(/[.\s/-]/g, "");
      found.set(id, {
        name: source.name.slice(0, 250),
        externalId: kind + ":" + id,
        website: website && !platform(website) ? website : undefined,
        address: first(r.address, r.street, r.fullAddress, business.street, headquarters.line1),
        city: first(r.city, business.city, headquarters.city),
        state: first(r.state, business.state, headquarters.geographicArea),
        category: first(source.category, r.categoryName, r.industry, r.category),
        size: source.size,
        cnpj: tax && /^\d{14}$/.test(tax) ? tax : undefined,
        email,
        phone: publicBusiness
          ? first(
              r.phoneUnformatted,
              r.phone,
              r.phoneNumber,
              r.phone1,
              r.phone2,
              ...strings(r.phones),
            )
          : undefined,
        profiles,
        evidence: [evidence],
      });
    }
  }
  return [...found.values()];
}
