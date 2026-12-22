import Image from "next/image";

// https://www.gstatic.com/images/branding/productlogos/ads/v5/192px.svg
export function GoogleAdsIcon({ size = 20 }: { size?: number }) {
  return <Image alt="" width={size} height={size} className="shrink-0" src="/brand/google/ads.svg" unoptimized />;
}
