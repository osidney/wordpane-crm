// O relatório nunca usa URLs, campanhas ou identificadores de clique como nomes de grupos.
export const sources = {
  google: "Google", instagram: "Instagram", facebook: "Facebook", meta: "Meta",
  whatsapp: "WhatsApp", linkedin: "LinkedIn", tiktok: "TikTok", youtube: "YouTube",
  bing: "Bing", email: "E-mail", x: "X", pinterest: "Pinterest",
  other: "Outras origens", unknown: "Sem origem identificada", legacy: "Sem histórico de origem",
} as const;
export type TrafficSource = keyof typeof sources;
const aliases = new Map<string, TrafficSource>([
  ["google", "google"], ["googleads", "google"], ["google_ads", "google"], ["adwords", "google"],
  ["instagram", "instagram"], ["ig", "instagram"], ["instagram_ads", "instagram"],
  ["facebook", "facebook"], ["fb", "facebook"], ["facebook_ads", "facebook"],
  ["meta", "meta"], ["meta_ads", "meta"], ["wa", "whatsapp"], ["whatsapp", "whatsapp"],
  ["linkedin", "linkedin"], ["tiktok", "tiktok"], ["youtube", "youtube"], ["yt", "youtube"],
  ["bing", "bing"], ["microsoft", "bing"], ["twitter", "x"], ["x", "x"],
  ["pinterest", "pinterest"], ["email", "email"], ["e-mail", "email"], ["newsletter", "email"],
]);
const clickSources = {
  gclid:"google", gbraid:"google", wbraid:"google", fbclid:"meta", fbc:"meta",
  msclkid:"bing", ttclid:"tiktok", li_fat_id:"linkedin", twclid:"x", epik:"pinterest",
} as const;
export function trafficSource(origin: Record<string, string | undefined>): TrafficSource {
  const source = origin.utm_source?.trim().toLowerCase() || "";
  if (source) return aliases.get(source) ?? "other";
  const signals = new Set(Object.entries(clickSources).filter(([key]) => origin[key]).map(([, value]) => value));
  if (signals.size === 1) return [...signals][0]!;
  if (origin.utm_medium?.toLowerCase() === "email") return "email";
  return "unknown";
}
export function sourceLabel(source?: string | null) {
  return !source ? sources.legacy : Object.hasOwn(sources,source) ? sources[source as TrafficSource] : sources.unknown;
}
export function viewSource(header: string | null): TrafficSource {
  return header && header !== "legacy" && Object.hasOwn(sources,header) ? header as TrafficSource : "unknown";
}
