import { createHash } from "node:crypto";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret } from "@/lib/crypto";
import { zernioConnectionsOfOrg } from "./conexiones";
import { extraInboxEnabled } from "./module";

export async function savedKeys(org: string) {
  if (!(await extraInboxEnabled(org))) return [];
  const t = schema.zernioInboxAccount;
  const [channels, extra] = await Promise.all([
    zernioConnectionsOfOrg(org),
    getDb()
      .select({ name: t.displayName, cipher: t.tokenCipher, iv: t.tokenIv, tag: t.tokenTag })
      .from(t)
      .where(scoped(t.organizationId, org)),
  ]);
  const tokens = new Map<string, string>();
  for (const item of channels) tokens.set(item.token, item.name || item.channel);
  for (const item of extra) tokens.set(decryptSecret(item), item.name);
  return [...tokens].map(([token, name]) => ({
    id: createHash("sha256").update(org).update("\0").update(token).digest("hex"),
    label: name + " · •••• " + token.slice(-4),
    token,
  }));
}

export async function savedToken(org: string, id: string) {
  return (await savedKeys(org)).find((key) => key.id === id)?.token;
}
