import { parseWameIdentity, type WameChannel } from "./wame";
import { uazKey } from "./uaz-account";

/** Mesma chave de crm_contact_connection no PostgreSQL. O nome da conta pode mudar. */
export function wameConnectionKey(channel: WameChannel, instanceId: string) {
  return `${channel}:wame-${instanceId}`;
}

/** Chaves anteriores do roteamento de IA são preservadas em instalações existentes. */
export function agentConnectionKey(channel: string, identity: string) {
  if (identity.startsWith("wame:")) {
    const wame = parseWameIdentity(identity);
    return wame?.channel === channel ? wameConnectionKey(wame.channel, wame.id) : null;
  }
  return channel === "whatsapp" ? "wa:" + uazKey(identity) : channel;
}
