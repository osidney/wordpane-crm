import type { InstagramRule } from "./automation-store";
import type { InstagramCredentials } from "./credentials";
import { getInstagramPublicationPreview, listInstagramMedia } from "./send";
import { matchesInstagramKeyword } from "@/lib/instagram-automations";

// A mídia é imutável. Compartilhe somente a data pública dentro da mesma conta.
const dates = new Map<string, Promise<string | undefined>>();
async function publishedAt(credentials: InstagramCredentials, id: string) {
  if (!/^\d{1,40}$/.test(id)) return;
  const key = JSON.stringify([
    credentials.organizationId,
    credentials.source,
    credentials.igUserId,
    credentials.accountRef,
    id,
  ]);
  const cached = dates.get(key);
  if (cached) return cached;
  const lookup = (async () => {
    const preview = await getInstagramPublicationPreview(credentials, id).catch(
      () => null,
    );
    if (preview?.id === id && preview.publishedAt) return preview.publishedAt;
    if (credentials.source === "zernio")
      return (await listInstagramMedia(credentials)).posts.find(
        (p) => p.id === id,
      )?.publishedAt;
  })().catch(() => undefined);
  if (dates.size >= 1024) dates.delete(dates.keys().next().value!);
  dates.set(key, lookup);
  const result = await lookup;
  if (!result && dates.get(key) === lookup) dates.delete(key);
  return result;
}

export async function matchingPostRule(
  options: InstagramRule[],
  text: string,
  credentials: InstagramCredentials,
  postId: string,
) {
  // A consulta já ordena por escopo e ativação. Não consulte a rede se uma regra específica já correspondeu.
  for (const rule of options) {
    if (
      !matchesInstagramKeyword(
        text,
        rule.settings.keywords,
        rule.settings.match,
      )
    )
      continue;
    if (rule.settings.futureOnly) {
      const date = await publishedAt(credentials, postId);
      if (
        !date ||
        !rule.active_since ||
        !(Date.parse(date) >= Date.parse(rule.active_since))
      )
        continue;
    }
    return rule;
  }
}
