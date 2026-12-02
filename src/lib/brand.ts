export const PRODUCT_NAME = "WordPane CRM";
export const BRAND_ASSETS = "/brand/wordpane";

export function isWordPaneName(name: string): boolean {
  return /^(wordpane|wordpane crm)$/i.test(name.trim());
}
