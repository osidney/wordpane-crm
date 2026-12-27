import { z } from "zod";
import type { Teammate } from "./work-queue";

export const TEAM_PAGE_SIZE = 60;
export const TEAM_TEXT_LIMIT = 8000;

const peer = z.string().trim().min(1).max(128);
const messageId = z.number().int().positive();
const before = z.coerce.number().int().positive().optional();
const group = z.uuid();
export const teamQuery = z.union([
  z.strictObject({ peer, before }),
  z.strictObject({ group, before }),
  z.strictObject({ workspace: z.literal("1") }),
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

export const teamGroupCreate = z.strictObject({
  name: z.string().trim().min(1).max(80).refine(name => !/\p{Cc}/u.test(name)),
  memberIds: z.array(peer).min(1).max(99).refine(ids => ids.length === new Set(ids).size),
  clientId: z.uuid(),
});
export const teamPost = z.union([
  teamSend, teamSend.omit({ peer: true }).extend({ group }), teamGroupCreate,
]);
export const teamPatch = z.union([teamRead, teamRead.omit({ peer: true }).extend({ group })]);

export type TeamMessage = {
  senderName?: string;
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
export type TeamGroup = {
  id: string;
  name: string;
  members: Teammate[];
  createdAt: string;
  unread: number;
  last: { mine: boolean; text: string; sentAt: string; senderName: string } | null;
};
export type TeamTarget = TeamPeer | TeamGroup;
export type TeamWorkspace = {
  peers: TeamPeer[];
  groups: TeamGroup[];
  me: Teammate;
  unavailable: Teammate[];
};
export type TeamHistory = { messages: TeamMessage[]; more: boolean };

function normalize(name: string) {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR");
}

export function searchPeers<T extends { name: string; unread?: number }>(peers: T[], query: string, unreadOnly = false) {
  const needle = normalize(query.trim());
  return peers.filter(row => (!unreadOnly || (row.unread ?? 0) > 0) && normalize(row.name).includes(needle));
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
