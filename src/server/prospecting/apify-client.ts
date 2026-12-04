export type Run = {
  id: string;
  status: string;
  defaultDatasetId?: string;
  usageTotalUsd?: number;
  meta?: { userAgent?: string };
};

export class ApifyHttpError extends Error {
  constructor(readonly status: number) {
    super("Apify HTTP " + status);
  }
}
export async function apifyRequest<T>(
  resource: string,
  token: string,
  init: RequestInit = {},
  agent?: string,
): Promise<T> {
  const r = await fetch("https://api.apify.com/v2/" + resource, {
    ...init,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
      ...(agent ? { "User-Agent": agent } : {}),
    },
  });
  if (!r.ok) throw new ApifyHttpError(r.status);
  return r.json() as Promise<T>;
}
export type Pricing = {
  pricingModel: string;
  startedAt: string;
  minimalMaxTotalChargeUsd?: number;
  isPPEPlatformUsagePaidByUser?: boolean;
  pricePerUnitUsd?: number;
  tieredPricing?: unknown;
};
export function checkPricing(
  plans: Pricing[],
  cap: number,
  limit: number,
  now = Date.now(),
) {
  const price = [...plans]
    .filter((p) => Date.parse(p.startedAt) <= now)
    .sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt))[0];
  if (
    !price ||
    plans.some(
      (p) =>
        Date.parse(p.startedAt) > now && Date.parse(p.startedAt) < now + 600000,
    )
  )
    return "A tabela de preços desta fonte não está disponível ou será alterada durante a execução.";
  if ((price.minimalMaxTotalChargeUsd ?? 0) > cap)
    return "O mínimo cobrado pela fonte excede o teto autorizado.";
  if (
    price.pricingModel === "PAY_PER_EVENT" &&
    !price.isPPEPlatformUsagePaidByUser
  )
    return null;
  if (
    price.pricingModel === "PRICE_PER_DATASET_ITEM" &&
    !price.tieredPricing &&
    typeof price.pricePerUnitUsd === "number" &&
    Number.isFinite(price.pricePerUnitUsd) &&
    price.pricePerUnitUsd > 0
  )
    return price.pricePerUnitUsd * limit <= cap + 1e-9
      ? null
      : "O preço por resultado excede o teto para o volume solicitado.";
  return "O modelo de cobrança da fonte não permite confirmar o teto autorizado.";
}

export async function launchRun(
  actor: string,
  input: object,
  token: string,
  jobId: string,
  cap: number,
  limit: number,
) {
  const qs = new URLSearchParams({
    maxTotalChargeUsd: String(cap),
    maxItems: String(limit),
    timeout: "600",
    waitForFinish: "0",
  });
  return (
    await apifyRequest<{ data: Run }>(
      "acts/" + encodeURIComponent(actor) + "/runs?" + qs,
      token,
      { method: "POST", body: JSON.stringify(input) },
      "WordPaneCRM/Prospecting-" + jobId,
    )
  ).data;
}
export async function reconcileRun(
  job: { id: string; actor: string },
  token: string,
) {
  // The provider exposes the initiating User-Agent on each run's metadata.
  // Recover an accepted POST without submitting a second billable run.
  let offset = 0;
  for (let page = 0; page < 5; page++) {
    const { data } = await apifyRequest<{ data: { items: Run[] } }>(
      "acts/" +
        encodeURIComponent(job.actor) +
        "/runs?desc=true&limit=100&offset=" +
        offset,
      token,
    );
    const match = data.items.find(
      (r) => r.meta?.userAgent === "WordPaneCRM/Prospecting-" + job.id,
    );
    if (match) return match;
    if (data.items.length < 100) break;
    offset += 100;
  }
  return null;
}
