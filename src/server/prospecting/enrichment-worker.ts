import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import {
  buildActor,
  normalizeDiscovery,
  type Source,
  type SearchSpec,
} from "./apify-actors";
import {
  ApifyHttpError,
  apifyRequest,
  checkPricing,
  launchRun,
  reconcileRun,
  type Pricing,
  type Run,
} from "./apify-client";
import { finishEnrichment, type EnrichmentCandidate } from "./enrichment";

type Job = {
  id: string;
  job_id: string;
  organization_id: string;
  source: Source;
  status: "queued" | "starting" | "running";
  actor: string | null;
  actor_run_id: string | null;
  started_at: Date | null;
  attempts: number;
  max_charge_usd: string;
  result_limit: number | null;
  max_results: number;
  configured_cap: string;
  secret: EncryptedValue;
  lease: string;
  name: string;
  city: string | null;
  state: string | null;
  unit: string | null;
  website: string | null;
  profiles: { platform: string; url: string }[];
};

const active = ["READY", "RUNNING", "ABORTING", "TIMING-OUT"];
const rejectedLaunch = [400, 401, 402, 403, 404, 422];
const scanLimit = 5;

function textOf(value: unknown, max = 300): string | undefined {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, max)
    : undefined;
}
function values(value: unknown): unknown[] {
  return Array.isArray(value)
    ? value.slice(0, 30)
    : value == null
      ? []
      : [value];
}
function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function publishedWhatsApp(row: Record<string, unknown>) {
  const entries = [
    row.whatsapp,
    row.whatsappUrl,
    row.whatsapps,
    row.socialLinks,
    row.links,
    row.externalUrls,
  ];
  for (const entry of entries.flatMap(values)) {
    const link = textOf(
      typeof entry === "string" ? entry : record(entry).url,
      600,
    );
    if (!link) continue;
    try {
      const u = new URL(link);
      if (u.protocol !== "https:" || u.username || u.password || u.port)
        continue;
      const number =
        u.hostname === "wa.me"
          ? /^\/(\d{8,15})\/?$/.exec(u.pathname)?.[1]
          : ["api.whatsapp.com", "web.whatsapp.com"].includes(u.hostname) &&
              /^\/send\/?$/.test(u.pathname)
            ? u.searchParams.get("phone")
            : null;
      if (number && /^[1-9]\d{7,14}$/.test(number)) return link;
    } catch {
      /* Somente links públicos explícitos. */
    }
  }
}

export function enrichmentCandidates(
  source: Source,
  rows: unknown[],
  limit: number,
): EnrichmentCandidate[] {
  const result: EnrichmentCandidate[] = [];
  for (const raw of rows.slice(0, limit)) {
    const outer = record(raw);
    const records =
      source === "website" && Array.isArray(outer.organicResults)
        ? outer.organicResults.slice(0, limit)
        : [outer];
    for (const entry of records) {
      const row = record(entry);
      const [item] = normalizeDiscovery(
        source,
        [{ ...row, phonesUncertain: [] }],
        1,
      );
      const sourceUrl = item?.evidence[0]?.url;
      if (!item || !sourceUrl) continue;
      const people = values(row.people ?? row.employees)
        .flatMap((p) => {
          const person = record(p),
            name = textOf(person.name ?? person.fullName),
            role = textOf(person.role ?? person.title);
          if (!name || !role) return [];
          return [
            {
              name,
              role,
              url: textOf(person.url ?? person.linkedinUrl, 700) || sourceUrl,
            },
          ];
        })
        .slice(0, 15);
      result.push({
        source,
        sourceUrl,
        name: item.name,
        city: item.city,
        state: item.state,
        address: item.address,
        website: item.website,
        category: item.category,
        profiles: item.profiles,
        email: item.email,
        phone: item.phone,
        cnpj: textOf(row.cnpj ?? row.CNPJ),
        unit: textOf(row.unit ?? row.branchName),
        size: textOf(row.companySize ?? row.employeeCountRange),
        whatsapp: publishedWhatsApp(row),
        people,
      });
      if (result.length >= limit) return result;
    }
  }
  return result;
}

async function claim() {
  const [job] = await getSql()<Job[]>`with picked as (
    select r.id from prospect_enrichment_source r join prospect_enrichment_job j on j.id=r.job_id
    join prospect_apify_config conf on conf.organization_id=j.organization_id
    where r.status in ('queued','starting','running') and j.status in ('queued','running') and r.next_at<=now()
    and exists (select 1 from settings_module m where m.organization_id=j.organization_id and m.module='prospecting')
    order by r.next_at,r.id for update of r skip locked limit 1
  ), held as (
    update prospect_enrichment_source r set lease=${randomUUID()},next_at=now()+interval '3 minutes' from picked where picked.id=r.id returning r.*
  ), job as (
    update prospect_enrichment_job j set status='running' from held h where j.id=h.job_id returning j.id,j.company_id,j.organization_id
  ) select h.*,j.organization_id,p.name,p.city,p.state,p.unit,p.website,p.profiles,conf.secret,conf.max_results,conf.max_charge_usd configured_cap
    from held h join job j on j.id=h.job_id join prospect_company p on p.organization_id=j.organization_id and p.id=j.company_id
    join prospect_apify_config conf on conf.organization_id=j.organization_id`;
  return job;
}
type Phase = Job["status"] | "completed" | "failed" | "inconclusive";
async function update(
  job: Job,
  status: Phase,
  opts: {
    run?: string;
    cost?: number;
    candidates?: EnrichmentCandidate[];
    error?: string;
    delay?: number;
    retry?: boolean;
  } = {},
) {
  await getSql()`update prospect_enrichment_source set status=${status},lease=null,actor_run_id=coalesce(${opts.run ?? null},actor_run_id),
  next_at=now()+${opts.delay ?? 15}*interval '1 second',attempts=${opts.retry ? job.attempts + 1 : 0},cost_usd=coalesce(${opts.cost ?? null}::numeric,cost_usd),
  error=${opts.error ?? null},candidates=coalesce(${opts.candidates ? JSON.stringify(opts.candidates) : null}::text::jsonb,candidates)
  where id=${job.id} and lease=${job.lease}`;
}
function companySpec(job: Job, limit: number): SearchSpec {
  const url =
    job.source === "website"
      ? job.website
      : job.profiles?.find((p) => p.platform === job.source)?.url;
  return {
    requestId: job.id,
    query: [job.name, job.unit].filter(Boolean).join(" "),
    location: [job.city, job.state].filter(Boolean).join(", "),
    service: "Enriquecimento",
    urls: url ? [url] : [],
    sources: [job.source],
    limit,
    mode: "review",
    cadence: "once",
    consent: true,
  };
}

async function finalize() {
  const sql = getSql();
  const [j] = await sql`with picked as (
    select j.id from prospect_enrichment_job j where j.status='running' and j.finish_after<=now()
      and exists (select 1 from settings_module m where m.organization_id=j.organization_id and m.module='prospecting')
      and exists(select 1 from prospect_enrichment_source r where r.job_id=j.id)
      and not exists(select 1 from prospect_enrichment_source r where r.job_id=j.id and r.status in ('queued','starting','running'))
      order by j.finish_after,j.id for update skip locked limit 1)
    update prospect_enrichment_job j set finish_after=now()+interval '2 minutes', finish_attempts=finish_attempts+1 from picked where j.id=picked.id returning j.id,j.organization_id,j.finish_attempts`;
  if (!j) return false;
  const rows = await sql<
    {
      source: string;
      status: string;
      candidates: EnrichmentCandidate[];
      error: string | null;
    }[]
  >`select source,status,candidates,error from prospect_enrichment_source where job_id=${j.id} order by source`;
  const successes = rows.filter((r) => r.status === "completed");
  const errors = rows
    .filter((r) => r.error)
    .map((r) => r.source + ": " + r.error)
    .join(" · ")
    .slice(0, 1600);
  if (!successes.length) {
    await sql`update prospect_enrichment_job set status=${rows.some((r) => r.status === "inconclusive") ? "inconclusive" : "failed"},completed_at=now(),error=${errors || "Nenhuma fonte concluiu o enriquecimento."} where id=${j.id} and status='running'`;
  } else {
    try {
      if (errors)
        await sql`update prospect_enrichment_job set error=${errors} where id=${j.id} and status='running'`;
      await finishEnrichment(
        j.organization_id,
        j.id,
        successes.flatMap((r) => r.candidates),
      );
    } catch (error) {
      if (j.finish_attempts >= 10)
        await sql`update prospect_enrichment_job set status='failed',completed_at=now(),error='Não foi possível salvar os resultados das fontes.' where id=${j.id} and status='running'`;
      throw error;
    }
  }
  return true;
}

export async function processEnrichmentJob() {
  if (await finalize()) return true;
  const job = await claim();
  if (!job) return false;
  let phase = job.status;
  try {
    const token = decryptSecret(job.secret);
    if (phase === "queued") {
      const limit = Math.min(scanLimit, job.max_results);
      const cap = Math.min(
        Number(job.max_charge_usd),
        Number(job.configured_cap),
      );
      if (!(limit >= 1 && cap > 0)) {
        await update(job, "failed", {
          cost: 0,
          error: "Os limites do enriquecimento estão desativados.",
        });
        return true;
      }
      const { actor, input } = buildActor(job.source, companySpec(job, limit));
      const terms = await apifyRequest<{ data: { pricingInfos?: Pricing[] } }>(
        "acts/" + encodeURIComponent(actor),
        token,
      );
      const reason = checkPricing(terms.data.pricingInfos ?? [], cap, limit);
      if (reason) {
        await update(job, "failed", { cost: 0, error: reason });
        return true;
      }
      const held =
        await getSql()`update prospect_enrichment_source r set status='starting',started_at=now(),actor=${actor},result_limit=${limit}
        where r.id=${job.id} and r.lease=${job.lease} and exists(select 1 from settings_module m where m.organization_id=${job.organization_id} and m.module='prospecting') returning r.id`;
      if (!held.length) return true;
      phase = "starting";
      const run = await launchRun(actor, input, token, job.id, cap, limit);
      if (!run.id)
        throw Error("A Apify não retornou o identificador da execução.");
      await update(job, "running", { run: run.id });
    } else if (!job.actor_run_id) {
      if (!job.actor) throw Error("Execução sem fonte.");
      const restored = await reconcileRun(
        { id: job.id, actor: job.actor },
        token,
      );
      if (restored?.id) await update(job, "running", { run: restored.id });
      else if (job.attempts >= 5)
        await update(job, "inconclusive", {
          error:
            "Início sem confirmação. Confira a execução na Apify antes de solicitar outra.",
        });
      else await update(job, "starting", { retry: true, delay: 45 });
    } else {
      const { data: run } = await apifyRequest<{ data: Run }>(
        "actor-runs/" + encodeURIComponent(job.actor_run_id),
        token,
      );
      if (run.id !== job.actor_run_id)
        throw Error("A execução retornada pela Apify não confere.");
      const cost =
        typeof run.usageTotalUsd === "number" &&
        Number.isFinite(run.usageTotalUsd) &&
        run.usageTotalUsd >= 0
          ? run.usageTotalUsd
          : undefined;
      if (active.includes(run.status)) {
        if (
          job.started_at &&
          Date.now() - job.started_at.getTime() > 24 * 60 * 60 * 1000
        )
          await update(job, "inconclusive", {
            error:
              "A execução excedeu o prazo de acompanhamento. Confira o estado na Apify.",
          });
        else await update(job, "running", { delay: 20 });
      } else if (run.status !== "SUCCEEDED" || !run.defaultDatasetId)
        await update(job, "failed", {
          cost,
          error: "A fonte encerrou sem concluir o enriquecimento.",
        });
      else {
        const limit = Math.min(scanLimit, job.result_limit ?? 1);
        const rows = await apifyRequest<unknown[]>(
          "datasets/" +
            encodeURIComponent(run.defaultDatasetId) +
            "/items?clean=true&limit=" +
            limit,
          token,
        );
        if (!Array.isArray(rows))
          throw Error("Resposta de resultados inválida.");
        const candidates = enrichmentCandidates(job.source, rows, limit);
        await update(job, "completed", { candidates, cost });
      }
    }
  } catch (error) {
    if (
      job.status === "queued" &&
      error instanceof ApifyHttpError &&
      rejectedLaunch.includes(error.status)
    )
      await update(job, "failed", {
        cost: 0,
        error:
          "A Apify recusou a consulta ou o início da coleta (HTTP " +
          error.status +
          ").",
      });
    else if (
      job.status === "queued" &&
      error instanceof ApifyHttpError &&
      error.status === 429
    ) {
      if (job.attempts < 5)
        await update(job, "queued", { retry: true, delay: 90 });
      else
        await update(job, "failed", {
          cost: 0,
          error:
            "A Apify manteve o limite de requisições. A coleta não foi iniciada.",
        });
    } else if (job.attempts >= 10)
      await update(job, phase === "queued" ? "failed" : "inconclusive", {
        cost: phase === "queued" ? 0 : undefined,
        error:
          "A Apify não confirmou o resultado. Confira a execução na conta conectada.",
      });
    else
      await update(job, phase, {
        retry: true,
        delay: Math.min(180, 20 * (job.attempts + 1)),
      });
  }
  return true;
}
