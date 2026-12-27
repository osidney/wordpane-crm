import { wameEnabled } from "@/server/wame/flag";
import { wameConnectionKey } from "@/lib/channel-connections";
import { parseWameIdentity, type WameSummary } from "@/lib/wame";

/** Somente dados públicos por canal. Nunca encaminhar a chave da instância ao cliente. */
export function wameAccounts(instances: readonly WameSummary[]) {
  return instances.flatMap(instance => instance.enabledChannels.map(channel => {
    const lastInboundAt = instance.lastInbound[channel] ?? null;
    return {
      id: instance.id,
      key: wameConnectionKey(channel, instance.id),
      channel,
      name: instance.name,
      blocked: instance.blocked,
      connected: !instance.blocked && !!lastInboundAt,
      lastInboundAt,
    };
  }));
}

export async function listWameAccounts(org?: string) {
  if (!org || !wameEnabled()) return [];
  const { listWameInstances } = await import("@/server/wame/settings");
  return wameAccounts(await listWameInstances(org));
}

/** Uma leitura para a lista toda, inclusive quando há mais de uma conexão por canal. */
export async function wameDirectory(org: string) {
  const accounts = await listWameAccounts(org);
  const names = new Map(accounts.map(a => [a.key, `WAME · ${a.name}`]));
  return (identity: string) => {
    const wame = parseWameIdentity(identity);
    return wame ? names.get(wameConnectionKey(wame.channel, wame.id)) ?? "WAME" : undefined;
  };
}
