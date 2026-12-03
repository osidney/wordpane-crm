import { createHmac, timingSafeEqual } from "node:crypto";
import { getEnv } from "@/lib/env";
export function shareToken(id: string) {
  return (
    id +
    "." +
    createHmac("sha256", getEnv().ENCRYPTION_KEY)
      .update("sales-share:" + id)
      .digest("base64url")
  );
}
export function shareId(token: string) {
  const id = token.split(".")[0] || "";
  if (!/^[a-f0-9-]{36}$/.test(id)) return null;
  const expected = Buffer.from(shareToken(id)),
    actual = Buffer.from(token);
  return actual.length === expected.length && timingSafeEqual(actual, expected)
    ? id
    : null;
}
export function shareUrl(id: string) {
  return new URL("/api/public/sales/" + shareToken(id), getEnv().APP_BASE_URL)
    .href;
}
