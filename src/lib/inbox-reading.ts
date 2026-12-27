import type { MessageDto } from "./types";

/** O contador do CRM só aumenta na entrada, mesmo com respostas da IA entre mensagens. */
export function firstUnreadId(
  messages: readonly Pick<MessageDto, "id" | "direction">[],
  count: number,
) {
  if (!Number.isInteger(count) || count <= 0) return null;
  let first: string | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const item = messages[i]!;
    if (item.direction !== "in") continue;
    first = item.id;
    if (--count === 0) break;
  }
  return first;
}

/** A consulta pode incluir parte das mensagens recebidas por SSE desde o clique. */
export function threadSnapshot<T extends Pick<MessageDto, "id" | "direction">>(
  history: T[],
  arrivals: ReadonlyMap<string, T>,
  unreadAtOpen: number,
) {
  if (!arrivals.size) return { messages: history, firstUnread: firstUnreadId(history, unreadAtOpen) };
  const previous = history.filter(item => !arrivals.has(item.id));
  const known = new Set(history.map(item => item.id));
  const messages = history.concat([...arrivals.values()].filter(item => !known.has(item.id)));
  return {
    messages,
    firstUnread: firstUnreadId(previous, unreadAtOpen) ??
      messages.find(item => item.direction === "in" && arrivals.has(item.id))?.id ?? null,
  };
}
