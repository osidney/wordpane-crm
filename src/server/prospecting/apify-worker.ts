import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import {
  buildActor,
  normalizeDiscovery,
  type SearchSpec,
  type Source,
} from "./apify-actors";
import { scheduleDueSearch } from "./apify";
import { ingestDiscovery } from "./companies";
import { queueProspect } from "./outreach";

type Run = {
  id: string;
  status: string;
  defaultDatasetId?: string;
  usageTotalUsd?: number;
  meta?: { userAgent?: string };
};
type Job = {
  id: string;
  search_id: string;
  source: Source;
  actor: string;
  status: string;
  actor_run_id: string | null;
  started_at: Date | null;
  attempts: number;
  max_charge_usd: string;
  secret: EncryptedValue;
  organization_id: string;
  owner_id: string | null;
  spec: SearchSpec;
  lease: string;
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
type Pricing = {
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
async function reconcile(job: Job, token: string) {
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

function siteHost(url: string) {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}
async function seedWebsites(job: Job) {
  const rows = await getSql()<
    { id: string; website: string }[]
  >`select c.id,c.website from prospect_company c join prospect_discovery d
    on d.company_id=c.id and d.organization_id=c.organization_id where d.search_id=${job.search_id} and c.organization_id=${job.organization_id}
    and c.website is not null order by d.found_at,c.id`;
  const sites = new Map<string, (typeof rows)[number] | null>();
  for (const row of rows) {
    const host = siteHost(row.website);
    if (host) sites.set(host, sites.has(host) ? null : row);
  }
  return [...sites.values()]
    .filter((v): v is (typeof rows)[number] => !!v)
    .slice(0, job.spec.limit);
}
async function leaseJob(): Promise<Job | undefined> {
  const lease = randomUUID();
  const [j] = await getSql()<Job[]>`with picked as (
    select j.id from prospect_search_source j join prospect_search s on s.id=j.search_id
    where j.status in ('queued','starting','running') and j.next_at<=now()
    and (j.source<>'website' or j.status<>'queued' or not exists(
      select 1 from prospect_search_source sibling where sibling.search_id=j.search_id and sibling.source<>'website' and sibling.status in ('queued','starting','running')))
    and exists(select 1 from settings_module m where m.organization_id=s.organization_id and m.module='prospecting')
    order by j.next_at for update of j skip locked limit 1
  ), held as (
    update prospect_search_source j set lease=${lease},next_at=now()+interval '3 minutes'
    from picked p where j.id=p.id returning j.*
  ) select h.*,s.spec,s.organization_id,s.owner_id,c.secret from held h join prospect_search s on s.id=h.search_id
    join prospect_apify_config c on c.organization_id=s.organization_id`;
  return j;
}
async function update(
  job: Job,
  status: string,
  opts: {
    run?: string;
    cost?: number;
    found?: number;
    error?: string;
    delay?: number;
    increment?: boolean;
  } = {},
) {
  const { run, cost, found, error, delay = 15, increment = false } = opts;
  await getSql()`update prospect_search_source set status=${status},lease=null,
    actor_run_id=coalesce(${run ?? null},actor_run_id),cost_usd=coalesce(${cost ?? null}::numeric,cost_usd),
    found=coalesce(${found ?? null}::int,found),error=${error ?? null},next_at=now()+${delay}*interval '1 second',
    attempts=case when ${increment} then attempts+1 else 0 end
    where id=${job.id} and lease=${job.lease}`;
}
export async function processApifyJob() {
  const job = await leaseJob();
  if (!job) return false;
  let phase = job.status;
  try {
    const token = decryptSecret(job.secret);
    if (phase === "queued") {
      const linkedSites =
        job.source === "website" ? await seedWebsites(job) : [];
      const spec = linkedSites.length
        ? {
            ...job.spec,
            urls: [
              ...new Set([
                ...job.spec.urls,
                ...linkedSites.map((s) => s.website),
              ]),
            ],
          }
        : job.spec;
      const { actor, input } = buildActor(job.source, spec);
      const terms = await apifyRequest<{ data: { pricingInfos?: Pricing[] } }>(
        "acts/" + encodeURIComponent(actor),
        token,
      );
      const priceError = checkPricing(
        terms.data.pricingInfos ?? [],
        Number(job.max_charge_usd),
        job.spec.limit,
      );
      if (priceError) {
        await update(job, "failed", { cost: 0, error: priceError });
        return true;
      }
      const claimed =
        await getSql()`update prospect_search_source set status='starting',started_at=now(),actor=${actor} where id=${job.id} and lease=${job.lease} returning id`;
      if (!claimed.length) return true;
      phase = "starting";
      const run = await launchRun(
        actor,
        input,
        token,
        job.id,
        Number(job.max_charge_usd),
        job.spec.limit,
      );
      if (!run.id) throw Error("Resposta incompleta.");
      await update(job, "running", { run: run.id });
      return true;
    }
    if (!job.actor_run_id) {
      const recovered = await reconcile(job, token);
      if (recovered?.id) await update(job, "running", { run: recovered.id });
      else if (job.attempts >= 5)
        await update(job, "failed", {
          error:
            "Início inconclusivo. Confira as execuções na conta Apify antes de solicitar outra busca.",
        });
      else await update(job, "starting", { delay: 30, increment: true });
      return true;
    }
    const { data: run } = await apifyRequest<{ data: Run }>(
      "actor-runs/" + encodeURIComponent(job.actor_run_id),
      token,
    );
    const cost =
      typeof run.usageTotalUsd === "number" &&
      Number.isFinite(run.usageTotalUsd)
        ? run.usageTotalUsd
        : undefined;
    if (["READY", "RUNNING", "ABORTING", "TIMING-OUT"].includes(run.status)) {
      await update(job, "running");
      return true;
    }
    if (run.status !== "SUCCEEDED" || !run.defaultDatasetId) {
      await update(job, "failed", {
        error:
          "A execução na Apify terminou sem sucesso (" +
          String(run.status).slice(0, 40) +
          ").",
        cost,
      });
      return true;
    }
    const data = await apifyRequest<unknown[]>(
      "datasets/" +
        encodeURIComponent(run.defaultDatasetId) +
        "/items?clean=true&limit=" +
        job.spec.limit,
      token,
    );
    const normalized = normalizeDiscovery(job.source, data, job.spec.limit);
    const matched =
      job.actor === "vdrmota~contact-info-scraper"
        ? await seedWebsites(job)
        : [];
    const siteIds = new Map(matched.map((r) => [siteHost(r.website), r.id]));
    const enriched = normalized.map((company) => ({
      ...company,
      matchedCompanyId: company.website
        ? siteIds.get(siteHost(company.website))
        : undefined,
    }));
    const { companyIds } = await ingestDiscovery(
      job.organization_id,
      job.search_id,
      job.spec.service,
      enriched,
    );
    for (const id of companyIds)
      await queueProspect(
        job.organization_id,
        id,
        job.spec.service,
        job.spec.mode,
        job.search_id,
        job.owner_id,
      );
    await update(job, "completed", { found: companyIds.length, cost });
  } catch (e) {
    // 4xx das validações de lançamento não geram uma execução. Redefinir o
    // custo aqui libera a reserva. Timeout ou resposta perdida exige consulta.
    if (
      job.status === "queued" &&
      e instanceof ApifyHttpError &&
      [400, 401, 402, 403, 404, 422, 429].includes(e.status)
    ) {
      if (e.status === 429 && job.attempts < 5) {
        await update(job, "queued", { delay: 90, increment: true });
      } else
        await update(job, "failed", {
          cost: 0,
          error:
            "Apify recusou o início (HTTP " +
            e.status +
            "). Confira o token, a entrada e o saldo.",
        });
    } else if (job.attempts >= 12) {
      await update(job, "failed", {
        error:
          "Não foi possível concluir a consulta. Confira a execução na Apify.",
      });
    } else
      await update(job, phase, {
        delay: Math.min(180, 15 * (job.attempts + 1)),
        increment: true,
      });
  }
  return true;
}
export function startProspectingApify() {
  const state = globalThis as typeof globalThis & {
    __prospectingApify?: NodeJS.Timeout;
  };
  if (state.__prospectingApify) return;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      await scheduleDueSearch();
      for (let i = 0; i < 5 && (await processApifyJob()); i++) {
        /* limited batch */
      }
    } catch {
      console.error("[prospecção] Não foi possível consultar a fila Apify.");
    } finally {
      busy = false;
    }
  };
  state.__prospectingApify = setInterval(() => void tick(), 15000);
  state.__prospectingApify.unref();
  void tick();
}
