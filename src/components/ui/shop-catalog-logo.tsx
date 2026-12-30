import type { ShopCatalogProvider } from "@/lib/shop-catalog";

const marks = {
  woocommerce: <>
    <rect width="24" height="19" rx="5" y="2" fill="#8953b0"/>
    <path fill="#8953b0" d="M11 20l5 4-1-5"/>
    <path d="M4 6l2 10 4-6 2 6 2-11M19 9c-3-1-4 6-2 6 3 1 4-5 2-6Z" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
  </>,
  shopify: <>
    <path d="M4 6l13-3 4 3 2 16-22-2Z" fill="#87b347"/>
    <path fill="#639234" d="M17 3l4 3 2 16-7-1Z"/>
    <path fill="none" d="M7 7C8 0 14-2 14 7M10 6c0-5 6-7 6 0" stroke="#75a938" strokeWidth="1.5"/>
    <path fill="none" stroke="white" strokeWidth="2.4" d="M13 9c-4-2-7 2-4 4s1 5-3 3"/>
  </>,
  nuvemshop: <path d="M14 8a6 6 0 1 0 0 8m-4-8a6 6 0 1 1 0 8" fill="none" stroke="#2680ed" strokeWidth="3.2" strokeLinecap="round"/>,
  mercadolivre: <>
    <ellipse cx="12" cy="12" rx="12" ry="8.8" fill="#ffe600" stroke="#23347e" strokeWidth=".8"/>
    <path d="M1 10l6-1 4 1 3-1 8 2-3 5-2 1-2-2-2 1-6-1-2-2z" fill="#fff" stroke="#273680" strokeWidth=".9"/>
    <path d="M19 15l-7-4c-4 3-6 1-2-1l2-1" fill="#fff" stroke="#273680" strokeWidth=".9"/>
  </>,
  hotmart: <>
    <path fill="#fb5124" d="M17 1c-6 3-12 6-13 13A8.5 8.5 0 1 0 20 10l-3-4-1 4c-2-3-1-6 1-9"/>
    <circle cx="12.6" cy="15" r="3.6" fill="#fff"/>
  </>,
};

export function ShopCatalogLogo({provider}: {provider: ShopCatalogProvider}) {
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">{marks[provider]}</svg>;
}
