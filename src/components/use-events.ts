"use client";

import { useEffect, useRef } from "react";
import { esperaReintento } from "@/lib/avisos-sistema";
import { registrarConexion } from "./estado-conexion";

export type EventHandlers = {
  onTeamUpdated?: () => void;
  onRegistrationCompleted?: (data: {contactId: string; conversationId: string | null}) => void;
  onLeadCreated?: () => void;
  onAssignmentChanged?: (data:{email:boolean})=>void;
  onMessageChanged?: (data: { conversationId: string; messageId: string }) => void;
  onMessageNew?: (data: { conversationId: string; message: unknown; group?: boolean }) => void;
  onMessageStatus?: (data: {
    conversationId: string;
    messageId: string;
    status: string;
    /** Motivo, presente solo cuando status = "failed". */
    error?: string | null;
  }) => void;
  /** 044 — El adjunto de un mensaje terminó de descargarse (o falló). */
  onMessageMedia?: (data: {
    conversationId: string;
    messageId: string;
    media: unknown;
  }) => void;
  /** 074 — Se editó un mensaje (texto o pie). */
  onMessageUpdated?: (data: {
    conversationId: string;
    messageId: string;
    text: string | null;
    caption: string | null;
    editedAt: string;
    originalText: string | null;
  }) => void;
  onPipelineUpdated?: () => void;
  onConversationUpdated?: (data: { conversation: unknown }) => void;
  /** 026 */
  onConversationDeleted?: (data: {
    conversationId: string;
    contactId: string;
    contactDeleted: boolean;
  }) => void;
  onLabRun?: (data: {
    runId: string;
    status: string;
    progress: { done: number; total: number };
    score?: number | null;
  }) => void;
  /** 050 — Una nota interna nueva o borrada en una conversación. */
  onNoteNew?: (data: { conversationId: string; note: unknown }) => void;
  onNoteDeleted?: (data: { conversationId: string; noteId: string }) => void;
  /** 072 — Cambiaron las reacciones de un mensaje. */
  onReactionUpdated?: (data: {
    conversationId: string;
    messageId: string;
    reactions: unknown;
  }) => void;
  /** 015 — Algo cambió en la agenda (también cuando agenda la IA). */
  onBookingUpdated?: (data: { bookingId: string }) => void;
  /** Se llama tras RECONECTAR (no en la conexión inicial): catch-up con refetch. */
  onReconnect?: () => void;
};

/**
 * Suscripción SSE de la bandeja (contrato sse.md). El servidor no garantiza
 * replay, así que al reconectar el consumidor debe refetch con `since=`
 * (onReconnect).
 *
 * 056 · D6 — `EventSource` reintenta solo mientras la conexión se corta, pero
 * se rinde para siempre si el servidor responde con error (401, 502…). Aquí se
 * vuelve a abrir con espera creciente, y en el momento al volver la red o la
 * página al frente. El estado se reporta a la banda «sin conexión» (D5).
 */
export function useEvents(handlers: EventHandlers): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => subscribeEvents(handlersRef), []);
}

// Each tab has its own authenticated stream. Opening a card should not
// consume another HTTP/1.1 connection needed by navigation and API calls.
type Subscriber = { current: EventHandlers };
const subscribers = new Set<Subscriber>();
let disconnect: (() => void) | undefined;

export function subscribeEvents(ref: Subscriber) {
  subscribers.add(ref);
  disconnect ??= connectStream();
  return () => {
    subscribers.delete(ref);
    if (!subscribers.size) {
      disconnect?.();
      disconnect = undefined;
    }
  };
}

function notify(call: (handlers: EventHandlers) => void) {
  for (const ref of subscribers) {
    try {
      call(ref.current);
    } catch {
      // An error in one component must not interrupt the others.
    }
  }
}

const eventNames = {
  "team.updated": "onTeamUpdated",
  "contact.registration.completed": "onRegistrationCompleted",
  "lead.created": "onLeadCreated",
  "assignment.changed": "onAssignmentChanged",
  "message.changed": "onMessageChanged",
  "message.new": "onMessageNew",
  "message.status": "onMessageStatus",
  "message.media": "onMessageMedia",
  "message.updated": "onMessageUpdated",
  "note.new": "onNoteNew",
  "note.deleted": "onNoteDeleted",
  "reaction.updated": "onReactionUpdated",
  "pipeline.updated": "onPipelineUpdated",
  "conversation.updated": "onConversationUpdated",
  "conversation.deleted": "onConversationDeleted",
  "lab.run": "onLabRun",
  "booking.updated": "onBookingUpdated",
} as const satisfies Record<string, keyof EventHandlers>;

function connectStream() {
  let source: EventSource | null = null;
  let hadError = false;
  let intento = 0;
  let espera: ReturnType<typeof setTimeout> | null = null;
  let cerrado = false;

  const conectar = () => {
    if (cerrado) return;
    if (espera) clearTimeout(espera);
    espera = null;
    source?.close();
    const es = new EventSource("/api/events");
    source = es;

    for (const [event, handler] of Object.entries(eventNames)) {
      es.addEventListener(event, ev => {
        if (cerrado || es !== source) return;
        let data: unknown;
        try {
          data = JSON.parse((ev as MessageEvent).data);
        } catch {
          return;
        }
        if (handler === "onLeadCreated" || handler === "onPipelineUpdated" || handler === "onTeamUpdated") {
          notify(handlers => handlers[handler]?.());
        } else {
          notify(handlers => handlers[handler]?.(data as never));
        }
      });
    }

    es.onerror = () => {
      if (cerrado || es !== source) return;
      hadError = true;
      estado.caida();
      // CLOSED: el navegador ya no va a reintentar. Se reabre con espera.
      if (es.readyState === EventSource.CLOSED && !espera) {
        espera = setTimeout(conectar, esperaReintento(intento++));
      }
    };
    es.onopen = () => {
      if (cerrado || es !== source) return;
      intento = 0;
      estado.abierta();
      if (hadError) {
        hadError = false;
        notify(handlers => handlers.onReconnect?.());
      }
    };
  };

  // Reabrir ya, si no está abierta (la red volvió, la página volvió al
  // frente, o el operador pidió «Reintentar ahora»).
  const reabrirSiHaceFalta = () => {
    if (source?.readyState === EventSource.OPEN) {
      // La conexión sobrevivió al corte, pero lo que llegó mientras tanto
      // pudo no releerse (las peticiones fallaron sin red): puesta al día.
      if (hadError) {
        hadError = false;
        estado.abierta();
        notify(handlers => handlers.onReconnect?.());
      }
      return;
    }
    hadError = true;
    intento = 0;
    conectar();
  };
  const alVolverAlFrente = () => {
    if (document.visibilityState === "visible") reabrirSiHaceFalta();
  };
  const sinRed = () => {
    hadError = true;
    estado.caida();
  };

  const estado = registrarConexion(reabrirSiHaceFalta);
  conectar();
  window.addEventListener("online", reabrirSiHaceFalta);
  window.addEventListener("offline", sinRed);
  document.addEventListener("visibilitychange", alVolverAlFrente);

  return () => {
    cerrado = true;
    if (espera) clearTimeout(espera);
    source?.close();
    estado.quitar();
    window.removeEventListener("online", reabrirSiHaceFalta);
    window.removeEventListener("offline", sinRed);
    document.removeEventListener("visibilitychange", alVolverAlFrente);
  };
}
