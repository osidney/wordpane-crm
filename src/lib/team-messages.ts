import { z } from "zod";
import type { Teammate } from "./work-queue";

export const TEAM_PAGE_SIZE = 60;
export const TEAM_TEXT_LIMIT = 8000;

const peer = z.string().trim().min(1).max(128);
const messageId = z.number().int().positive();
export const teamQuery = z.union([
  z.strictObject({ peer, before: z.coerce.number().int().positive().optional() }),
  z.strictObject({ summary: z.literal("1") }),
  z.strictObject({}),
]);
export const teamSend = z.strictObject({
  peer,
  text: z.string().trim().min(1).max(TEAM_TEXT_LIMIT).refine(text => !text.includes("\u0000")),
  clientId: z.uuid(),
});
export const teamRead = z.strictObject({
  peer, ids: z.array(messageId).min(1).max(TEAM_PAGE_SIZE),
});

export type TeamMessage = {
  id: number;
  text: string;
  mine: boolean;
  sentAt: string;
  read: boolean;
};
export type TeamPeer = Teammate & {
  unread: number;
  last: { mine: boolean; text: string; sentAt: string } | null;
};
export type TeamHistory = { messages: TeamMessage[]; more: boolean };

function normalize(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export function searchPeers(peers: TeamPeer[], query: string, unreadOnly: boolean) {
  const needle = normalize(query.trim());
  return peers.filter(row => (!unreadOnly || row.unread > 0) && normalize(row.name).includes(needle));
}

/** A mesma mensagem pode chegar pelo retorno do envio, pela paginação e pela atualização ao vivo. */
export function mergeTeamMessages(previous: TeamMessage[], arrived: TeamMessage[]) {
  const byId = new Map(previous.map(message => [message.id, message]));
  for (const message of arrived) {
    const known = byId.get(message.id);
    if (!known?.read) byId.set(message.id, message);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
