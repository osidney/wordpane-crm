import { getSql } from "@/lib/db";
import { chooseWinner, version, type Spec } from "@/lib/email-marketing/campaign";
import { canRunMarketing } from "./access";
import { canSendTo } from "./audience";
import { emailMarketingEnabled } from "./module";
import { sampleStats } from "./reports";
import { selectWinner } from "./queue";
import { sendEmail, type Sender, MarketingError, SendingPaused } from "./sender";
import { hasJourneyLabel, processJourneys } from "./journey";

type Job = {
  id: string;
  token: string;
  name: string;
  email: string;
  contact_id: string;
  variant: number;
  actor_id: string;
  spec: Spec;
  sender: Sender;
};

// Serialize reservations per tenant, never hold a transaction during SMTP.
async function reserve(org: string): Promise<Job | "skipped" | null> {
  const sql = getSql();
  return sql.begin(async (tx) => {
    if (!(await emailMarketingEnabled(org, tx))) return null;
    const [s] = await tx`select daily_limit,interval_days,from_email from email_marketing_settings
    where organization_id=${org} and enabled for update`;
    if (!s) return null;
    const [cap] =
      await tx`select count(*)>=${s.daily_limit} full_day from email_marketing_jobs where organization_id=${org}
    and state in ('sending','sent','unknown','bounce','complaint')
    and coalesce(sent_at,claimed_at)>=date_trunc('day',now(),'America/Sao_Paulo')`;
    if (cap?.full_day) return null;
    const [job] = await tx<
      (Job & { tag: string | null })[]
    >`select j.id,j.token,j.name,j.email,j.contact_id,j.variant,c.actor_id,c.spec,c.sender,
   f.config->>'tag' as tag
   from email_marketing_jobs j join email_marketing_campaigns c on j.organization_id=c.organization_id and c.id=j.campaign_id
   left join email_marketing_journeys f on f.organization_id=c.organization_id
     and f.id::text||':'||f.version::text=c.journey_id and f.active
   where j.organization_id=${org} and j.state='pending' and c.state in ('running','testing','journey')
    and c.sender->>'fromEmail'=${s.from_email}
    and (c.journey_id is null or f.config->>'tag' is not null)
   order by j.created_at,j.id limit 1 for update of j,c skip locked`;
    if (!job) return null;
    const [recent] =
      await tx`select 1 from email_marketing_jobs where organization_id=${org} and email=${job.email}
    and (state='sending' or (state in ('sent','complaint','unknown')
    and coalesce(sent_at,claimed_at)>now()-${s.interval_days}::int*interval '1 day')) limit 1`;
    const reason = recent
      ? "Intervalo mínimo entre envios"
      : job.tag && !(await hasJourneyLabel(tx, org, job.contact_id, job.tag))
        ? "Etiqueta de entrada removida ou vencida"
        : null;
    await tx`update email_marketing_jobs set claimed_at=now(),state=${reason ? "skipped" : "sending"},
   detail=${reason} where organization_id=${org} and id=${job.id}`;
    return reason ? ("skipped" as const) : job;
  });
}

async function deliver(org: string, job: Job) {
  const sql = getSql();
  let status = "skipped",
    detail: string | null = "Autorização ou acesso indisponível";
  try {
    if ((await canRunMarketing(org, job.actor_id)) && (await canSendTo(org, job.contact_id, job.email))) {
      const accepted = await sendEmail(
        org,
        job.sender,
        job,
        { ...version(job.spec, job.variant), preheader: job.spec.preheader },
        job,
      );
      status = accepted ? "sent" : "failed";
      detail = accepted ? null : "Destinatário recusado";
    } else if (!(await emailMarketingEnabled(org))) {
      throw new SendingPaused();
    }
  } catch (error) {
    // Uma pausa comprovada antes do SMTP devolve a reserva à fila. Nunca
    // recolocar automaticamente uma mensagem cujo envio pode ter começado.
    if (error instanceof SendingPaused) {
      await sql`update email_marketing_jobs set state='pending',claimed_at=null,detail=null
        where organization_id=${org} and id=${job.id} and state='sending'`;
      return;
    }
    const e = error as { responseCode?: number; command?: string };
    const bounce = e.command === "RCPT TO" && [550, 551, 553].includes(e.responseCode ?? 0);
    if (bounce) {
      const { suppress } = await import("./audience");
      await suppress(org, job.email, "bounce");
    }
    status = bounce ? "bounce" : error instanceof MarketingError || e.responseCode ? "failed" : "unknown";
    detail =
      error instanceof MarketingError
        ? error.message
        : status === "unknown"
          ? "Confirme no provedor antes de repetir."
          : "O SMTP recusou a mensagem.";
  }
  await sql`update email_marketing_jobs set state=${status},detail=${detail},
 sent_at=case when ${status}='sent' then now() else null end
 where organization_id=${org} and id=${job.id} and state='sending'`;
}

async function advance(org: string) {
  const sql = getSql();
  await sql`update email_marketing_jobs set state='unknown',detail='Envio interrompido. Confira no provedor.'
  where organization_id=${org} and state='sending' and claimed_at<now()-interval '10 minutes'`;
  await sql`update email_marketing_jobs j set state='skipped',detail='Versão anterior da automação'
  from email_marketing_campaigns c where j.organization_id=${org} and c.organization_id=j.organization_id and c.id=j.campaign_id
  and j.state='pending' and c.journey_id is not null and not exists(select 1 from email_marketing_journeys f
    where f.organization_id=c.organization_id and f.id::text||':'||f.version::text=c.journey_id)`;
  await sql`update email_marketing_campaigns set state=case when spec->>'mode'='none' then 'running' else 'testing' end,
 updated_at=now() where organization_id=${org} and state='scheduled' and scheduled_at<=now()`;
  await sql`update email_marketing_campaigns c set state='completed',updated_at=now()
 where organization_id=${org} and state in ('running','testing')
 and not exists(select from email_marketing_jobs j where j.organization_id=c.organization_id and j.campaign_id=c.id and j.state in ('pending','sending','held'))`;
  await sql`update email_marketing_campaigns c set decision_at=now()+(spec->>'hours')::int*interval '1 hour'
 where organization_id=${org} and state='testing' and decision_at is null and not exists
 (select from email_marketing_jobs j where j.organization_id=c.organization_id and j.campaign_id=c.id and j.sample and j.state in ('pending','sending'))`;
  const ready = await sql<
    { id: string; metric: Spec["metric"]; deadline: Date }[]
  >`select id,spec->>'metric' metric,decision_at deadline
  from email_marketing_campaigns where organization_id=${org} and state='testing' and decision_at<=now()`;
  for (const c of ready) {
    const winner = chooseWinner(await sampleStats(org, c.id, c.deadline, c.metric === "sales"), c.metric);
    if (winner === null)
      await sql`update email_marketing_campaigns set state='review',updated_at=now() where organization_id=${org} and id=${c.id} and state='testing'`;
    else await selectWinner(org, c.id, winner, true);
  }
}

// O remetente faz parte da aprovação. Preserve a fila para permitir a retomada
// com o endereço original e nunca reescreva uma campanha que já teve envios.
async function pauseChangedSenders(org: string) {
  await getSql()`with changed as (
   select c.id,c.journey_id from email_marketing_campaigns c
   join email_marketing_settings s on s.organization_id=c.organization_id and s.enabled
   where c.organization_id=${org} and c.state in ('scheduled','running','testing','review','journey')
     and c.sender->>'fromEmail' is distinct from s.from_email
 ), paused as (
   update email_marketing_campaigns c set previous_state=c.state,state='paused',updated_at=now()
   from changed x where c.organization_id=${org} and c.id=x.id and x.journey_id is null
     and c.state in ('scheduled','running','testing','review') returning c.id
 ), flows as (
   update email_marketing_journeys f set active=false,revision=f.revision+1,updated_at=now()
   from changed x where f.organization_id=${org} and f.active
     and f.id::text||':'||f.version::text=x.journey_id returning x.id
 )
 update email_marketing_jobs j set detail=case when j.journey_key is null
   then 'O remetente mudou. Restaure o endereço anterior ou duplique e revise a campanha.'
   else 'O remetente mudou. Restaure o endereço anterior ou edite e salve uma nova versão do fluxo.' end
 where j.organization_id=${org} and j.state in ('pending','held')
   and j.campaign_id in (select id from paused union all select id from flows)`;
}

export async function processEmailMarketing(org: string, limit = 25) {
  if (!(await emailMarketingEnabled(org))) return;
  await pauseChangedSenders(org);
  await advance(org);
  for (let i = 0; i < limit; i++) {
    const job = await reserve(org);
    if (!job) break;
    if (job === "skipped") continue;
    await deliver(org, job);
  }
  if (await emailMarketingEnabled(org)) await advance(org);
}
const runtime = globalThis as typeof globalThis & { emailTimer?: ReturnType<typeof setInterval> };
export function startEmailMarketing() {
  if (runtime.emailTimer || process.env.NEXT_PHASE === "phase-production-build") return;
  let busy = false;
  runtime.emailTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const orgs = await getSql()<
        { org: string }[]
      >`select s.organization_id org from email_marketing_settings s
        join settings_module m on m.organization_id=s.organization_id and m.module='email_marketing'
        where s.enabled`;
      for (const { org } of orgs) {
        try {
          await processJourneys(org);
        } catch {
          console.error("[email-marketing] Falha ao processar automações.");
        }
        try {
          await processEmailMarketing(org);
        } catch {
          console.error("[email-marketing] Fila indisponível. Nova verificação no próximo ciclo.");
        }
      }
    } catch {
      console.error("[email-marketing] Não foi possível consultar as empresas.");
    } finally {
      busy = false;
    }
  }, 10000);
  runtime.emailTimer.unref();
}
