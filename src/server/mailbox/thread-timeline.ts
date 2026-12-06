type ThreadReference = { id: string; internetId: string | null; refs: string[] };

export function linkThreadReplies<T extends ThreadReference>(messages: T[]) {
  const ids = new Map<string, string>();
  for (const message of messages) {
    if (message.internetId) ids.set(message.internetId, message.id);
  }
  return messages.map(({ internetId, refs, ...message }) => {
    // In-Reply-To is stored last. If it is outside the visible history, use
    // the nearest visible ancestor from References.
    const parentRef = refs.findLast(ref => ref !== internetId && ids.has(ref));
    return { ...message, replyToId: parentRef ? ids.get(parentRef) ?? null : null };
  });
}
