import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";

function sign(purpose: string, org: string, value: string) {
  return createHmac("sha256", Buffer.from(getEnv().ENCRYPTION_KEY, "base64"))
    .update(JSON.stringify(["inter/v1", purpose, org, value]))
    .digest("base64url");
}
export const documentHash = (org: string, document: string) =>
  sign("document", org, document.replace(/\D/g, ""));
export const orderSignature = (org: string, body: string) =>
  sign("order", org, body);
export const webhookDigest = (key: string) => sign("callback", "", key);
export const webhookKey = (org: string, environment: string) =>
  Buffer.from(sign("webhook", org, environment), "base64url").toString("hex");
export const linkToken = (org: string, id: string) => sign("payment", org, id);
export function validLink(org: string, id: string, token: string) {
  return (
    /^[a-zA-Z0-9_-]{43}$/.test(token) &&
    timingSafeEqual(Buffer.from(linkToken(org, id)), Buffer.from(token))
  );
}
export function linkUrl(org: string, id: string) {
  return new URL(
    `/fatura/inter/${id}/${linkToken(org, id)}`,
    getEnv().APP_BASE_URL,
  ).href;
}
