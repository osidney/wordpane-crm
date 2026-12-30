/**
 * 054 — Los eventos que se pintan en el hilo (cambios de etapa y el traspaso a
 * una persona): el DTO y su texto. Puro, para probarlo sin servidor.
 */
import { LOSS_REASON_LABEL, type LossReason, type StageChangeSource } from "./types";
import { TEAM_PAUSE_LABELS } from "./agent-pause";

export type EventoHiloDto = {
  id: string;
  tipo: "etapa" | "traspaso" | "vuelta";
  texto: string;
  createdAt: string;
};

/**
 * Por qué la IA dejó de contestar, con las palabras del panel del contacto.
 * `hostilidad` faltaba allá: se agrega aquí y el panel lo usa.
 */
export const HANDOFF_LABELS: Record<string, string> = {
  ...TEAM_PAUSE_LABELS,
  cliente: "O cliente solicitou atendimento humano",
  modelo: "O agente encaminhou para a equipe",
  error: "Erro do provedor de IA",
  ventana: "Janela de 24h fechada",
  hostilidad: "O agente encaminhou a conversa após uma mensagem hostil",
  manual_reply: "Uma pessoa da equipe respondeu — IA em pausa",
  sin_respuesta: "O agente não conseguiu responder; a equipe precisa atender",
};

/** D1 — «Pasó a Interesado · por Ana», «Entró al embudo en Nuevo»… */
export function textoEventoEtapa(e: {
  fromStageName: string | null;
  toStageName: string;
  lossReason: LossReason | string | null;
  source: StageChangeSource | string;
  actorNombre: string | null;
}): string {
  const base = e.fromStageName === null ? `Entrou no funil em ${e.toStageName}` : `Avançou para ${e.toStageName}`;
  const motivo =
    e.lossReason && e.lossReason in LOSS_REASON_LABEL
      ? ` · ${LOSS_REASON_LABEL[e.lossReason as LossReason]}`
      : "";
  const quien = e.actorNombre
    ? ` · por ${e.actorNombre}`
    : e.source === "bot"
      ? " · pelo agente"
      : "";
  return `${base}${motivo}${quien}`;
}

/** D1 — «La IA se pausó: el cliente pidió un humano». */
export function textoTraspaso(motivo: string | null): string {
  const etiqueta = motivo ? HANDOFF_LABELS[motivo] : undefined;
  if (!etiqueta) return "A IA foi pausada";
  return `A IA foi pausada: ${etiqueta.charAt(0).toLowerCase()}${etiqueta.slice(1)}`;
}

/**
 * 076 — «La IA volvió a atender (24 h sin respuesta del equipo)» o
 * «… (terminó la pausa)». Lo que el dueño necesita leer es POR QUÉ volvió sola.
 */
export function textoVuelta(motivo: string, horas: number | null): string {
  if (motivo === "sin_equipo" && horas) {
    return `A IA voltou a atender (${horas} h sem resposta da equipe)`;
  }
  if (motivo === "pausa_vencida") return "A IA voltou a atender (fim da pausa)";
  return "A IA voltou a atender";
}
