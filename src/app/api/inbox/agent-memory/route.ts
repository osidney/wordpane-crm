import { z } from "zod";
import { apiError, withAuth, parseBody } from "@/lib/api";
import { editableMemory, writeMemory } from "@/server/ai/team-memory";
import { mismoOrigen } from "@/server/oauth/puerta";

const id = z.string().trim().min(1).max(160);
const base = z.object({
  thread: id,
  contact: id,
  version: z.uuid().nullable(),
});
const body = z.discriminatedUnion("op", [
  base.extend({
    op: z.literal("approve"),
    text: z.string().trim().min(1).max(2000),
  }),
  base.extend({ op: z.literal("erase"), version: z.uuid() }),
]);
const denied = () =>
  apiError(
    403,
    "forbidden",
    "Você precisa de acesso à conversa e permissão para editar contatos.",
  );
const json = (data: unknown) =>
  Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
export const GET = withAuth(async (s, req: Request) => {
  const thread = id.safeParse(new URL(req.url).searchParams.get("thread"));
  if (!thread.success) return apiError(422, "thread", "Escolha uma conversa.");
  const memory = await editableMemory(s, thread.data);
  return memory ? json(memory) : denied();
});
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req)) return denied();
  const input = await parseBody(req, body);
  if (!input.ok) return input.response;
  const data = input.data;
  const result = await writeMemory(
    s,
    data.thread,
    data.contact,
    data.version,
    data.op === "approve" ? data.text : null,
  );
  if (result === "denied") return denied();
  if (result === "conflict")
    return apiError(
      409,
      "version",
      "A memória mudou em outra janela. Copie suas alterações e reabra para conferir.",
    );
  return json({ ok: true });
});
