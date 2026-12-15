import { measured } from "./meter";
import { createHash } from "node:crypto";
import type { Agent } from "@/lib/agent-team";
import {
  buildIndex,
  ranked,
  type SearchSource,
  type SourceHit,
} from "@/lib/agent-retrieval";
import { visibleSources } from "./knowledge";

export function privateSourceId(doc: { name: string; body: string }) {
  return (
    "private:" +
    createHash("sha256")
      .update(JSON.stringify([doc.name, doc.body]))
      .digest("hex")
  );
}
// Reauthorize before every lookup. Only a bounded, process-local index of
// the exact visible versions is reusable, never a cached authorization.
type CacheEntry = {
  index: ReturnType<typeof buildIndex>;
  size: number;
  expires: number;
};
const cache = new Map<string, CacheEntry>();
const capacity = 1_200_000;
async function scopedIndex(org: string, agent: Agent, channel?:string, execution?:string) {
  const shared =
    agent.enabled && agent.permissions.includes("knowledge")
      ? await visibleSources(org, agent)
      : [];
  const sources: SearchSource[] = [
    ...(agent.policy?.documents ?? []).map((doc) => ({
      ...doc,
      id: privateSourceId(doc),
      version: 1,
    })),
    ...shared,
  ];
  const key = JSON.stringify([
    org,
    agent.id,
    agent.policy?.department,
    sources.map((s) => [s.id, s.version]),
  ]);
  const now = Date.now();
  let used = 0;
  for (const [k, v] of cache) {
    if (v.expires <= now) cache.delete(k);
    else used += v.size;
  }
  const found = cache.get(key);
  if (found) return found.index;
  if (!sources.length) return buildIndex(sources);
  const index = await measured({kind:"index",org,agent,channel,execution,provider:"local",model:"pt-BR"},async()=>buildIndex(sources));
  const size = sources.reduce((n, s) => n + s.body.length, 0);
  if (size && size <= capacity) {
    for (const [k, v] of cache) {
      if (used + size <= capacity && cache.size < 32) break;
      used -= v.size;
      cache.delete(k);
    }
    cache.set(key, { index, size, expires: now + 5 * 60000 });
  }
  return index;
}
export async function searchSources(
  org: string,
  agent: Agent,
  text: string,
  semantic = true,
  channel?:string, execution?:string,
): Promise<SourceHit[]> {
  if (!text.trim()) return [];
  return ranked(await scopedIndex(org, agent,channel,execution), text, semantic);
}
