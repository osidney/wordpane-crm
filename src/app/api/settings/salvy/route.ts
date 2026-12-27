import { z } from "zod";
import { apiError, withAuth, parseBody } from "@/lib/api";
import {
  canUseSalvy,
  connect,
  finish,
  provision,
  salvyPage,
} from "@/server/salvy/connection";
import { SalvyError } from "@/server/salvy/provider";

const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("connect"),
    key: z.string().trim().min(1).max(420),
  }),
  z.object({ action: z.literal("demo") }),
  z.object({
    action: z.literal("provision"),
    revision: z.uuid(),
    confirm: z.literal(true),
    name: z
      .string()
      .trim()
      .min(2)
      .max(60)
      .regex(/^[^\p{Cc}]+$/u),
    areaCode: z.number().int().min(11).max(99),
  }),
  z.object({
    action: z.enum(["reviewed", "disconnect"]),
    revision: z.uuid(),
    confirm: z.literal(true),
  }),
]);
const denied = () =>
  apiError(
    403,
    "forbidden",
    "Apenas administradores de conexões podem gerenciar números.",
  );
const reply = (data: object) =>
  Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
function failure(error: unknown) {
  if (error instanceof SalvyError)
    return apiError(
      error.uncertain ? 502 : 422,
      error.uncertain ? "check_order" : "salvy",
      error.message,
    );
  return apiError(
    500,
    "internal",
    "Não foi possível concluir a operação. Atualize para conferir a situação.",
  );
}

export const GET = withAuth(async (actor, req: Request) => {
  if (!canUseSalvy(actor)) return denied();
  const page = Number(new URL(req.url).searchParams.get("page") ?? 1);
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
    return apiError(400, "page", "Página inválida.");
  try {
    return reply(await salvyPage(actor.organizationId, page));
  } catch (e) {
    return failure(e);
  }
});

export const POST = withAuth(async (actor, req: Request) => {
  if (!canUseSalvy(actor)) return denied();
  if (
    req.headers.get("content-type")?.split(";")[0]?.trim() !==
      "application/json" ||
    ["cross-site", "same-site"].includes(
      req.headers.get("sec-fetch-site") ?? "",
    )
  )
    return denied();
  const parsed = await parseBody(req, command);
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;
  const org = actor.organizationId;
  try {
    switch (data.action) {
      case "demo":
        await connect(org, null);
        break;
      case "connect":
        await connect(org, data.key);
        break;
      case "provision":
        return reply({ created: await provision(org, data.revision, data) });
      default:
        await finish(org, data.revision, data.action === "disconnect");
    }
    return reply({ ok: true });
  } catch (e) {
    return failure(e);
  }
});
