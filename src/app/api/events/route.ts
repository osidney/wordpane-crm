import { canUseModule } from "@/lib/auth/crm-access";
import { canReadBooking, canReadContact, canReadConversation, readCrmAccess } from "@/server/access/scope";
import { requireSession, UnauthorizedError } from "@/lib/auth/session";
import { subscribe, subscribeTeamUpdates } from "@/server/events/bus";

/**
 * Canal SSE de la bandeja (contrato sse.md).
 * Headers exactos + heartbeat ~25s para sobrevivir detrás de Caddy/Traefik.
 * El servidor no garantiza replay: el cliente hace catch-up con `since=`.
 */
export const dynamic = "force-dynamic";

const HEARTBEAT_MS = 25_000;
const encoder = new TextEncoder();

export async function GET(req: Request) {
  let session;
  try {
    session = await requireSession();
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return new Response("Acesso não autenticado", { status: 401 });
    }
    throw err;
  }
  const { organizationId } = session;

  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup?.();
        }
      };

      send(`: conectado\n\n`);

      const unsubscribeTeam = subscribeTeamUpdates(organizationId, session.userId, () => {
        send("event: team.updated\ndata: {}\n\n");
      });

      const unsubscribe = subscribe(organizationId, (event) => {
        void (async () => {
          // Releia a política em conexões abertas antes de expor eventos da organização.
          const access = session.role === "owner" ? null : await readCrmAccess(organizationId, session.userId);
          const limited = access?.policy || access?.confidential || access?.connectionLimited;
          const viewer = { ...session, ...(access ? { access } : {}) };
          let visible = !limited;
          if (limited && event.type === "pipeline.updated") {
            visible = canUseModule(viewer,"pipeline");
          } else if (limited && event.type === "booking.updated") {
            visible = canUseModule(viewer, "calendar") && await canReadBooking(viewer, event.data.bookingId);
          } else if (limited && event.type === "lab.run") {
            visible = canUseModule(viewer, "lab");
          } else if (limited && event.type === "contact.registration.completed") {
            visible = canUseModule(viewer, "contacts") && await canReadContact(viewer, event.data.contactId) &&
              (!event.data.conversationId || (canUseModule(viewer, "inbox") && await canReadConversation(viewer, event.data.conversationId)));
          } else if (limited && "conversationId" in event.data && typeof event.data.conversationId === "string") {
            visible = canUseModule(viewer, "inbox") && await canReadConversation(viewer, event.data.conversationId);
          }
          if (!visible && !["assignment.changed", "conversation.updated", "conversation.deleted", "lead.created"].includes(event.type)) return;
          const type = visible ? event.type : "assignment.changed";
          const data = visible ? event.data : { email: false };
          send(`event: ${type}\nid: ${Date.now()}\ndata: ${JSON.stringify(data)}\n\n`);
        })().catch(() => cleanup?.());
      });

      const heartbeat = setInterval(() => send(`: ping\n\n`), HEARTBEAT_MS);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribeTeam();
        unsubscribe();
        try {
          controller.close();
        } catch {
          // ya cerrado
        }
      };

      req.signal.addEventListener("abort", () => cleanup?.());
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
      Connection: "keep-alive",
    },
  });
}
