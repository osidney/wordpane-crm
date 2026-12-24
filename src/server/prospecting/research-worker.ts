import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { chatJson } from "@/lib/ai";
import { resolveAiProvider } from "@/lib/ai/provider";
import type { ResearchBrief, ResearchStatus } from "@/lib/prospect-research";
import {
  apifyRequest, ApifyHttpError, checkPricing, launchRun, reconcileRun, type Pricing, type Run,
} from "./apify-client";
import {
  groundedBrief, researchActor, researchActorInput, researchDraft, researchEvidence, researchPrompt,
  type ResearchCompany,
} from "./research-model";

type Job = {
  id: string;
  organization_id: string;
  company_snapshot: ResearchCompany;
  service: string;
  status: "queued" | "starting" | "running" | "summarizing";
  actor_run_id: string | null;
  result_limit: number | null;
  started_at: Date | null;
  attempts: number;
  lease: string;
  secret: EncryptedValue;
  max_results: number;
  max_charge_usd: string;
  configured_cap: string;
};

const working = ["READY", "RUNNING", "ABORTING", "TIMING-OUT"];
const terminal = ["completed", "inconclusive", "failed"];
const rejected = [400, 401, 402, 403, 404, 422];

async function claim(): Promise<Job | undefined> {
  const [job] = await getSql()<Job[]>`with picked as (
    select r.id from prospect_research_job r
    join prospect_apify_config c on c.organization_id=r.organization_id
    join settings_module m on m.organization_id=r.organization_id and m.module='prospecting'
    where r.status in ('queued','starting','running','summarizing') and r.next_at<=now()
    order by r.next_at,r.id for update of r skip locked limit 1
  ), held as (
    update prospect_research_job r set lease=${randomUUID()},next_at=now()+interval '3 minutes'
    from picked p where r.id=p.id returning r.*
  ) select h.*,c.secret,c.max_results,c.max_charge_usd as configured_cap
    from held h join prospect_apify_config c on c.organization_id=h.organization_id`;
  return job;
}

async function update(job: Job, status: ResearchStatus, options: {
  run?: string;
  retry?: boolean;
  cost?: number;
  message?: string;
  brief?: ResearchBrief;
  delay?: number;
} = {}) {
  const done = terminal.includes(status);
  await getSql()`update prospect_research_job set status=${status},lease=null,
    actor_run_id=coalesce(${options.run ?? null},actor_run_id),
    cost_usd=coalesce(${options.cost ?? null}::numeric,cost_usd),
    attempts=case when ${options.retry === true} then attempts+1 else 0 end,
    completed_at=case when ${done} then now() else null end,
    message=${options.message ?? null},brief=${options.brief ? JSON.stringify(options.brief) : null}::jsonb,
    next_at=now()+(interval '1 second'*${options.delay ?? 15})
    where organization_id=${job.organization_id} and id=${job.id} and lease=${job.lease}`;
}

function traceCost(run: Run) {
  const cost = run.usageTotalUsd;
  return typeof cost === "number" && Number.isFinite(cost) && cost >= 0 ? cost : undefined;
}

async function finishResearch(job: Job, run: Run, token: string, markSummarizing: () => void) {
  const cost = traceCost(run);
  if (run.status !== "SUCCEEDED" || !run.defaultDatasetId) {
    await update(job, "failed", { cost, message: "A Apify encerrou a pesquisa sem resultados utilizáveis." });
    return;
  }
  const limit = job.result_limit ?? 1;
  const rows = await apifyRequest<unknown[]>(
    "datasets/" + encodeURIComponent(run.defaultDatasetId) + "/items?clean=true&fields=organicResults&limit=" + limit,
    token,
  );
  if (!Array.isArray(rows)) throw new Error("Resposta inválida da pesquisa.");
  const evidence = researchEvidence(rows.slice(0, limit), job.company_snapshot, new Date().toISOString().slice(0, 10));
  if (!evidence.length) {
    await update(job, "inconclusive", { cost, message: "As fontes encontradas não permitiram confirmar a empresa. Confira o site, o CNPJ ou a cidade antes de pesquisar novamente." });
    return;
  }

  markSummarizing();
  const [reserved] = await getSql()`update prospect_research_job
    set status='summarizing',cost_usd=coalesce(${cost ?? null}::numeric,cost_usd)
    where organization_id=${job.organization_id} and id=${job.id} and lease=${job.lease}
      and exists(select 1 from settings_module where organization_id=${job.organization_id} and module='prospecting')
    returning id`;
  if (!reserved) return;
  const result = await chatJson(researchDraft, researchPrompt(job.company_snapshot, job.service, evidence), {
    role:"prospecting", organizationId: job.organization_id, timeoutMs: 15000,
  });
  if (!result.ok) {
    await update(job, "inconclusive", { message: "A coleta foi concluída, mas a IA não conseguiu preparar o briefing. Confira a configuração do provedor." });
    return;
  }
  const brief = groundedBrief(result.data, evidence);
  await update(job, brief.facts.length ? "completed" : "inconclusive", {
    brief,
    message: brief.facts.length ? undefined : "As fontes não sustentaram fatos suficientes para o briefing.",
  });
}

export async function processResearchJob() {
  const job = await claim();
  if (!job) return false;
  let phase = job.status;
  try {
    if (phase === "summarizing") {
      await update(job, "inconclusive", { message: "A síntese foi interrompida. Confira o histórico antes de pedir outra pesquisa." });
      return true;
    }
    const token = decryptSecret(job.secret);
    if (phase === "queued") {
      const provider = await resolveAiProvider(job.organization_id,"prospecting");
      if (!provider.ok || !provider.provider.model?.trim()) {
        await update(job, "failed", { cost: 0, message: "Configure um provedor de IA ativo e um modelo antes de pesquisar." });
        return true;
      }
      const cap = Math.min(Number(job.max_charge_usd), Number(job.configured_cap));
      const limit = Math.min(2, job.max_results);
      const { data } = await apifyRequest<{ data: { pricingInfos?: Pricing[] } }>(
        "acts/" + encodeURIComponent(researchActor), token,
      );
      const reason = data.pricingInfos
        ? checkPricing(data.pricingInfos, cap, limit)
        : "O preço da pesquisa não pôde ser confirmado na Apify.";
      if (reason) {
        await update(job, "failed", { cost: 0, message: reason });
        return true;
      }
      const [reserved] = await getSql()`update prospect_research_job
        set status='starting',started_at=now(),result_limit=${limit}
        where organization_id=${job.organization_id} and id=${job.id} and lease=${job.lease}
          and exists(select 1 from settings_module where organization_id=${job.organization_id} and module='prospecting')
        returning id`;
      if (!reserved) return true;
      phase = "starting";
      const run = await launchRun(researchActor, researchActorInput(job.company_snapshot, limit), token, job.id, cap, limit);
      if (!run.id) throw new Error("Execução sem identificador.");
      await update(job, "running", { run: run.id });
    } else if (!job.actor_run_id) {
      const run = await reconcileRun({ id: job.id, actor: researchActor }, token);
      if (run?.id) await update(job, "running", { run: run.id });
      else if (job.attempts >= 5)
        await update(job, "inconclusive", { message: "A Apify não confirmou o início. Confira o histórico antes de solicitar novamente." });
      else await update(job, "starting", { delay: 45, retry: true });
    } else {
      const { data: run } = await apifyRequest<{ data: Run }>(
        "actor-runs/" + encodeURIComponent(job.actor_run_id), token,
      );
      if (run.id !== job.actor_run_id) throw new Error("Execução divergente.");
      if (working.includes(run.status)) {
        if (job.started_at && Date.now() - new Date(job.started_at).getTime() > 24 * 60 * 60 * 1000)
          await update(job, "inconclusive", { message: "A pesquisa excedeu o prazo de acompanhamento na Apify." });
        else await update(job, "running", { delay: 20 });
      } else {
        await finishResearch(job, run, token, () => { phase = "summarizing"; });
      }
    }
  } catch (error) {
    if (error instanceof ApifyHttpError && rejected.includes(error.status) && job.status === "queued") {
      await update(job, "failed", { cost: 0, message: "A Apify recusou a pesquisa. Confira o token, a configuração e o saldo em Prospecção." });
    } else if (phase === "summarizing" || job.attempts >= 8) {
      await update(job, phase === "queued" ? "failed" : "inconclusive", {
        cost: phase === "queued" ? 0 : undefined,
        message: "Não foi possível confirmar o resultado da pesquisa. Confira o histórico antes de tentar novamente.",
      });
    } else {
      await update(job, phase, { retry: true, delay: Math.min(180, 20 * (job.attempts + 1)) });
    }
  }
  return true;
}
