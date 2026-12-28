import { z } from "zod";
import { sumable } from "./money";

const id = z.string().trim().min(1).max(128);
export const dealDetailsSchema = z.object({
  dealTitle: z.string().trim().min(1).max(140),
  serviceName: z.string().trim().min(1).max(120),
  dealCycle: z.enum(["once", "monthly"]),
  dealOwnerId: id.nullable(),
}).strict();

export const createDealSchema = dealDetailsSchema.extend({
  contactId: id,
  funnelId: id,
  stageId: id,
  amountCents: z.number().int().min(0).max(2_147_483_647).nullable(),
  dealRequestId: z.uuid(),
});

type Deal = {
  id: string;
  stageId: string;
  dealCycle?: "once" | "monthly";
  serviceState?: "active" | "paused" | "ended";
  amountCents: number | null;
  currency: string | null;
};

export function dealSummary(
  deals: readonly Deal[],
  stages: readonly { id: string; kind: string }[],
  currency: string,
  simulateWin?: string,
) {
  const kinds = new Map(stages.map(stage => [stage.id, stage.kind]));
  const result = {
    open: 0, won: 0, monthlyOpen: 0, monthlyWon: 0, onceOpen: 0, onceWon: 0,
    otherCurrency: 0, unpriced: 0,
  };
  for (const deal of deals) {
    const kind = kinds.get(deal.stageId);
    if (kind !== "open" && kind !== "won") continue;
    const won = kind === "won" || deal.id === simulateWin;
    if (won) result.won++;
    else result.open++;
    if (won && deal.dealCycle === "monthly" && deal.serviceState && deal.serviceState !== "active") continue;
    if (deal.amountCents === null) result.unpriced++;
    else if (!sumable(deal, currency)) result.otherCurrency++;
    else if (deal.dealCycle === "monthly") result[won ? "monthlyWon" : "monthlyOpen"] += deal.amountCents;
    else result[won ? "onceWon" : "onceOpen"] += deal.amountCents;
  }
  return result;
}
