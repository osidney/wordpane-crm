"use server";
import { z } from "zod";
import { createHash } from "node:crypto";
import { marketingOwner, filters } from "./access";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  candidates,
  destinations,
  dispatch,
  type Destination,
  type Candidate,
} from "./conversions";

const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("list"),
    page: z.number().int().min(0).default(0),
    event: z.string().max(30).default(""),
  }),
  z.object({ op: z.literal("review"), id: z.string().length(64) }),
  z.object({
    op: z.literal("approve"),
    id: z.string().length(64),
    approval: z.string().length(64),
    consent: z.literal(true),
    proof: z.string().trim().min(4).max(120),
  }),
]);
type Option = { label: string; approval: string };
function fingerprint(user: string, row: Candidate, d: Destination) {
  return createHash("sha256")
    .update(JSON.stringify([user, row, d]))
    .digest("hex");
}
export async function conversionAction(
  scope: unknown,
  params: unknown,
): Promise<{
  items?: Candidate[];
  total?: number;
  demo?: boolean;
  enabled?: boolean;
  options?: Option[];
  state?: string;
  error?: string;
}> {
  const s = await marketingOwner(),
    q = filters.safeParse(scope),
    input = schema.safeParse(params);
  if (!s || !q.success || !input.success)
    return { error: "Confira a permissão e os dados da revisão." };
  const org = s.organizationId,
    p = input.data;
  if (
    !checkRateLimit("marketing:events:" + org, { windowMs: 60000, max: 40 })
      .allowed
  )
    return { error: "Aguarde um minuto antes de revisar mais conversões." };
  try {
    const { currency, days, provider, account } = q.data;
    const rows = await candidates(org, currency, days, provider, account);
    const demo = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
    const enabled = demo || process.env.MARKETING_CONVERSION_WRITES === "1";
    if (p.op === "list") {
      const filtered = p.event ? rows.filter((r) => r.event === p.event) : rows;
      return {
        demo,
        enabled,
        total: filtered.length,
        items: filtered.slice(10 * p.page, 10 * p.page + 10).map((r) => ({
          id: r.id,
          lead: r.lead,
          name: r.name,
          event: r.event,
          campaign: r.campaign,
          account: r.account,
          provider: r.provider,
          time: r.time,
          amount: r.amount,
          currency: r.currency,
          state: r.state,
          blocked: r.blocked,
        })),
      };
    }
    const row = rows.find((r) => r.id === p.id);
    if (!row || !enabled || row.blocked || row.state)
      return { error: "Evento indisponível. Atualize o painel." };
    const { token, options } = await destinations(org, row);
    if (!options.length)
      return {
        error:
          "Nenhum destino compatível. Confira as regras de encaminhamento da conta na Zernio.",
      };
    if (p.op === "review")
      return {
        options: options.map((d) => ({
          label: d.destinationId + " · perfil " + d.profileId,
          approval: fingerprint(s.userId, row, d),
        })),
      };
    const target = options.find(
      (d) => fingerprint(s.userId, row, d) === p.approval,
    );
    if (!target)
      return {
        error: "Os dados mudaram. Revise novamente antes de confirmar.",
      };
    return {
      state: await dispatch(org, s.userId, row, target, p.proof, token),
    };
  } catch {
    return {
      error:
        "Não foi possível concluir a consulta. Atualize o histórico antes de repetir.",
    };
  }
}
