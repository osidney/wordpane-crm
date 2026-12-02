type SentMessage = {
  direction: string;
  type: string;
  status: string;
  waMessageId: string | null;
  interactivePreview: unknown;
  mediaAssetId: string | null;
};

export function sentMessageActions(m: SentMessage) {
  const remove = m.direction === "out" && m.type !== "revoked" &&
    Boolean(m.waMessageId?.startsWith("uaz:")) && ["sent", "delivered", "read"].includes(m.status);
  return { remove, edit: remove && m.type === "text" && !m.interactivePreview && !m.mediaAssetId };
}
