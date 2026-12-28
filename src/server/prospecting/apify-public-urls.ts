import { isIP } from "node:net";
import type { Source } from "./apify-actors";

const domains: Record<string, string> = {
  instagram: "instagram.com",
  linkedin: "linkedin.com",
  facebook: "facebook.com",
  tiktok: "tiktok.com",
  youtube: "youtube.com",
  threads: "threads.com",
  x: "x.com",
  reddit: "reddit.com",
  pinterest: "pinterest.com",
};

export function web(raw: unknown): string | undefined {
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
      h.endsWith(".") ||
      /\.(local|internal|lan|home|localdomain|localhost|test|invalid|example|onion)$/.test(h)
    )
      return;
    u.hash = "";
    for (const k of [...u.searchParams.keys()])
      if (/^(utm_|fbclid$|gclid$|igsh$|si$|ref_src$)/i.test(k)) u.searchParams.delete(k);
      else if (
        /^(token|access_token|api[_-]?key|auth|password|secret|signature|session|code)$/i.test(k)
      )
        return;
    return u.toString();
  } catch {
    return;
  }
}
export function platform(url: string) {
  const h = new URL(url).hostname;
  if (h === "youtu.be") return "youtube";
  if (h === "threads.net" || h.endsWith(".threads.net")) return "threads";
  if (h === "twitter.com" || h.endsWith(".twitter.com")) return "x";
  if (
    /^(?:.+\.)?(?:wa\.me|whatsapp\.com|t\.me|mercadolivre\.com\.br|olx\.com\.br|ifood\.com\.br)$/.test(
      h,
    )
  )
    return "other";
  return Object.keys(domains).find((k) => h === domains[k] || h.endsWith("." + domains[k]));
}
export function profileUrl(source: Source, url: string) {
  if (platform(url) !== source) return false;
  const path = new URL(url).pathname;
  switch (source) {
    case "linkedin":
      return /^\/company\/[\w%-]+\/?$/i.test(path);
    case "instagram":
      return /^\/[\w.]+\/?$/.test(path) && !/^\/(p|reel|explore|stories|accounts)\/?$/i.test(path);
    case "facebook":
      return (
        /^\/(?:[\w.%-]+\/?|people\/[\w.%-]+\/\d+\/?)$/.test(path) &&
        !/^\/(?:watch|groups|reels|share|marketplace|events)\/?$/i.test(path)
      );
    case "tiktok":
      return /^\/@[\w.%-]+\/?$/.test(path);
    case "youtube":
      return /^\/(?:@[\w.%-]+|(?:channel|user|c)\/[\w.%-]+)\/?$/.test(path);
    case "threads":
      return /^\/@[\w.]+\/?$/.test(path);
    case "x":
      return /^\/[\w]{1,15}\/?$/.test(path) && !/^\/(?:search|home|explore|i)\/?$/i.test(path);
    case "pinterest":
      return /^\/[\w.%-]+\/?$/.test(path) && !/^\/(?:pin|search)\/?$/i.test(path);
    case "reddit":
      return /^\/(?:user|u)\/[\w-]+\/?$/.test(path);
    default:
      return false;
  }
}
