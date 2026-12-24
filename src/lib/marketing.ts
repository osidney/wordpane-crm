export const providers = [
  "google",
  "meta",
  "tiktok",
  "linkedin",
  "microsoft",
  "pinterest",
  "amazon",
  "openai",
  "x",
] as const;
export type Provider = (typeof providers)[number];
export const providerNames: Record<Provider, string> = {
  google: "Google Ads",
  meta: "Meta Ads",
  tiktok: "TikTok Ads",
  linkedin: "LinkedIn Ads",
  microsoft: "Microsoft Ads",
  pinterest: "Pinterest Ads",
  amazon: "Amazon Ads",
  openai: "OpenAI Ads",
  x: "X Ads",
};
export function isProvider(value: unknown): value is Provider {
  return typeof value === "string" && providers.some((p) => p === value);
}
export function sourceProvider(source: string): Provider | null {
  const clean = source
    .toLowerCase()
    .trim()
    .replace(/[ _-]/g, "")
    .replace(/ads$/, "");
  if (isProvider(clean)) return clean;
  switch (clean) {
    case "fb":
    case "ig":
    case "facebook":
    case "instagram":
      return "meta";
    case "bing":
      return "microsoft";
    case "twitter":
      return "x";
    case "chatgpt":
      return "openai";
    default:
      return null;
  }
}
export type Metrics = {
  spend: number;
  leads: number;
  qualified: number;
  sales: number;
  revenue: number;
  paid: number;
  clicks: number;
  impressions: number;
  conversations: number;
  proposals: number;
};
export type Ad = Metrics & {
  groupId?:string; groupName?:string; audience?:string;
  id: string;
  name: string;
  status: string;
  creativeUrl: string | null;
  previewUrl: string | null;
};
export type Campaign = Metrics & {
  id: string;
  name: string;
  provider: Provider;
  accountId: string;
  status: string;
  ads: Ad[];
};
export type MarketingLead = {
  accountId?:string;
  id: string;
  name: string;
  contactId: string;
  conversationId: string | null;
  campaignId: string;
  campaign: string;
  provider: Provider;
  ad: string;
  adId?:string;
  qualified: boolean;
  sale: boolean;
  amount: number | null;
  quality: string;
  reason: string;
  objection: string;
  nextAction: string;
};
export type PaidDimension=Metrics & {kind:"group"|"audience";name:string;campaign:string;provider:Provider;accountId:string;tracked:boolean}
export type MarketingReport = {
  dimensions?:PaidDimension[];
  heat?: number[];
  timeZone?:string;
  start: string;
  end: string;
  currency: string;
  totals: Metrics;
  previous: Metrics;
  comparable?: boolean;
  daily: (Metrics & { date: string })[];
  campaigns: Campaign[];
  leads: MarketingLead[];
  alerts: string[];
  recommendations: string[];
  unattributed: number;
  unattributedSales: number;
};


// Zernio grants Ads and messaging independently, even on the same platform.
export function zernioAdsProvider(platform: string) {
  return providers.find(p => platform.toLowerCase() === p + "ads");
}

export type AdsConnection = {
  provider: Provider;
  id: string;
  name: string;
  currency: string;
  error: boolean;
  synced: boolean;
};
