import { getSql } from "@/lib/db";

type Note = {
  message_id: string;
  transcript: string | null;
  state: string;
  show_transcript: boolean;
};

// O disparo pode chegar antes do processamento da nota. Nunca consuma a
// transcrição temporária de um contato configurado somente para resumo.
export async function waitForAudio(ids: string[], read: () => Promise<Note[]>) {
  if (!ids.length) return "";
  for (let attempt = 0; attempt <= 8; attempt++) {
    const notes = await read();
    const batch = ids.map((id) => notes.find((n) => n.message_id === id));
    if (batch.some((n) => !n?.show_transcript))
      return "Áudio sem transcrição habilitada. Confira a mensagem na conversa.";
    if (batch.every((n) => n?.transcript?.trim())) return "";
    if (batch.some((n) => !n?.transcript?.trim() && n?.state !== "pending"))
      return "Não foi possível transcrever o áudio. Confira a mensagem na conversa.";
    if (attempt < 8) await new Promise((resolve) => setTimeout(resolve, 750));
  }
  return "Transcrição de áudio ainda pendente. Confira a mensagem na conversa.";
}

export function audioIssue(org: string, conversation: string, ids: string[]) {
  return waitForAudio(ids, async () => {
    const sql = getSql();
    return sql<
      Note[]
    >`select message_id,transcript,state,show_transcript from audio_note where organization_id=${org} and conversation_id=${conversation} and message_id=any(${sql.array(ids)}::text[])`;
  });
}
