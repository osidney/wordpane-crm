export type GroupParticipant = { contactId?: string; id: string; aliases: string[]; name: string | null };
export type GroupMention = { id: string; label: string };

export function participantAddress(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{5,20})(?::\d+)?@(s\.whatsapp\.net|c\.us|lid)$/.exec(value.trim());
  return match ? match[1] + "@" + (match[2] === "c.us" ? "s.whatsapp.net" : match[2]) : null;
}

export function participantName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/gu, " ").slice(0, 120);
  return name && !/^\+?[\d\s().-]+(?:@\S+)?$/u.test(name) && name !== "Participante" ? name : null;
}

export function mentionNumber(id: string) {
  return id.split("@", 1)[0]!;
}

export function displayGroupText(text: string | null | undefined, names?: ReadonlyMap<string, string>) {
  if (!text || !names) return text;
  return text.replace(/(?<![\p{L}\p{N}_.@/])@(\d{5,20})(?:@(?:s\.whatsapp\.net|c\.us|lid))?(?![\p{L}\p{N}_@])/gu,
    (_match, number: string) => "@" + (names.get(number) ?? "Participante"));
}

export function groupMentionToken(text: string, caret: number) {
  const match = /(?:^|\s)@([^@\n]{0,80})$/u.exec(text.slice(0, caret));
  return match ? { start: caret - match[1]!.length - 1, end: caret, query: match[1]! } : null;
}

export function groupMentionPayload(text: string, mentions: GroupMention[]) {
  const used = new Set<string>();
  const labels = new Map(mentions.map(({ id, label }) => [label, id]));
  const alternatives = [...labels.keys()].sort((a, b) => b.length - a.length)
    .map(label => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!alternatives.length) return { text, mentions: undefined };
  const pattern = new RegExp("(?<![\\p{L}\\p{N}_.@/])@(" + alternatives.join("|") + ")(?![\\p{L}\\p{N}_@])", "gu");
  const wireText = text.replace(pattern, (match, label: string) => {
    const id = labels.get(label);
    if (!id) return match;
    const number = mentionNumber(id);
    used.add(number);
    return "@" + number;
  });
  return { text: wireText, mentions: used.size ? [...used].join(",") : undefined };
}
