import { z } from "zod";
import { getSql } from "@/lib/db";
import { ZERNIO_BASE } from "@/server/zernio";
import { marketingZernioToken } from "./connectors";
export const networks = {
  meta: "facebook",
  google: "google",
  tiktok: "tiktok",
  x: "twitter",
} as const;
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,110}$/);
const target = z.object({
  account: id,
  provider: z.enum(["meta", "google", "tiktok", "x"]),
  campaign: id,
});
export const request = target
  .extend({
    operation: z.enum(["paused", "active", "daily"]),
    amount: z.number().int().positive().safe().optional(),
  })
  .refine(
    (a) =>
      a.campaign !== "ungrouped" &&
      (a.operation === "daily"
        ? a.provider === "google" && a.amount !== undefined
        : a.amount === undefined),
  );
export type Draft = {
  input: z.infer<typeof request>;
  org: string;
  user: string;
  manager: string;
  name: string;
  currency: string;
  expires: number;
};
export const denied = {
  error: "Operação indisponível. Confira a conta, a campanha e as permissões.",
};
export const enabled = () =>
  process.env.MARKETING_ZERNIO_WRITES === "1" &&
  process.env.WORDPANE_LOCAL_SIMULATOR !== "1";
export async function lookup(org: string, p: z.infer<typeof target>) {
  const [account] =
    await getSql()`select m.manager_id, a.currency, d.campaign_name from marketing_account a
 join marketing_access m using(organization_id,provider,account_id)
 join marketing_daily d using(organization_id,provider,account_id)
 where a.organization_id=${org} and a.provider=${p.provider} and a.account_id=${p.account} and a.source='zernio' and a.enabled and d.campaign_id=${p.campaign}
 order by d.day desc limit 1`;
  return account;
}
export async function applyCampaign(
  draft: Draft,
  beforeConfirm?: () => Promise<boolean>,
): Promise<{ error?: string; message?: string }> {
  if (
    !enabled() ||
    !request.safeParse(draft.input).success ||
    draft.expires <= Date.now()
  )
    return denied;
  const p = draft.input;
  const current = await lookup(draft.org, p);
  if (
    current?.manager_id !== draft.manager ||
    current.currency !== draft.currency ||
    current.campaign_name !== draft.name
  )
    return denied;
  const token = await marketingZernioToken(draft.org, p.provider, p.account);
  if (!token) return denied;
  const platform = networks[p.provider];
  const budget = p.operation === "daily";
  const operation = budget
    ? { budget: { amount: p.amount, type: "daily" } }
    : { status: p.operation };
  const send = (method: string, path: string, body?: object) =>
    fetch(ZERNIO_BASE + "/ads/" + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify(body),
    });
  const unknown = {
    error:
      "Confirmação indisponível. Verifique o status na plataforma antes de tentar novamente.",
  };
  try {
    const staged = await send(
      "PUT",
      "campaigns/" + p.campaign + (budget ? "" : "/status"),
      { platform, ...operation, stage: true },
    );
    if (staged.status !== 202) return denied;
    const change = z
      .object({
        change: z.object({
          id,
          type: z.literal(budget ? "campaign_update" : "campaign_status"),
          status: z.literal("staged"),
          accountId: z.literal(draft.manager),
          platform: z.literal(platform),
          adAccountId: z.literal(
            p.provider === "meta" ? "act_" + p.account : p.account,
          ),
          targetId: z.literal(p.campaign),
          body: z
            .object({
              platform: z.literal(platform),
              ...(budget
                ? {
                    budget: z
                      .object({
                        amount: z.literal(p.amount!),
                        type: z.literal("daily"),
                      })
                      .strict(),
                  }
                : { status: z.literal(p.operation) }),
            })
            .strict(),
        }),
      })
      .safeParse(await staged.json());
    if (
      !change.success ||
      !enabled() ||
      draft.expires <= Date.now() ||
      (beforeConfirm && !(await beforeConfirm()))
    )
      return denied;
    const response = await send(
      "POST",
      "changes/" + change.data.change.id + "/confirm",
    );
    if (response.status !== 200)
      return response.status === 409
        ? {
            error:
              "Alteração recusada. Confira se a campanha mudou ou se o orçamento é compartilhado.",
          }
        : unknown;
    const result = await response.json();
    if (
      (!budget && result?.status !== p.operation) ||
      (budget && !(result?.updated > 0))
    )
      return unknown;
    return {
      message:
        "Solicitação aceita pela Zernio. Confira a veiculação na plataforma e sincronize a conta.",
    };
  } catch {
    return unknown;
  }
}
