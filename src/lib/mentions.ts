import { z } from "zod";

export const mentionKind = z.enum(["conversation", "lead", "mail", "prospect", "proposal"]);
export type MentionKind = z.infer<typeof mentionKind>;
export const mentionIds = z.array(z.string().min(1).max(200)).max(20).optional();

export const mentionElementId = (note: string) => "crm-note-" + note;

export function mentionHref(kind: MentionKind, record: string, note: string) {
  const notes = new URLSearchParams({ nota: note });
  switch (kind) {
    case "conversation": notes.set("conversation",record); return "/inbox?" + notes;
    case "lead": notes.set("oferta",record); return "/pipeline?" + notes;
    case "mail": notes.set("thread",record); return "/emails?" + notes;
    case "prospect": notes.set("empresa",record); return "/prospeccao?" + notes;
    case "proposal": notes.set("id",record); return "/propostas?" + notes;
  }
}
