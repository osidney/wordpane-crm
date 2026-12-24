import { verifySend, verifyMissionActive } from "@/server/prospecting/mission";
import { OutreachError } from "@/server/prospecting/recipient";
import { finishAutonomy } from "@/server/autonomy/gate";
import {canDispatchCadence} from "@/server/prospecting/cadence-dispatch";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";
import { automaticRecipientProblem } from "@/server/prospecting/auto-permission";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { prepareCampaignMessage } from "./variables";
import { campaign, type Content } from "@/lib/wa-campaign";
import { interactiveSchema } from "@/lib/uazapi-interactive";
import { uazKey } from "@/lib/uaz-account";
import { getOrCreateConversation } from "@/server/inbox/ingest";
import { SendError, sendText, sendUazInteractive, sendUazPoll, sendUazCampaignMedia } from "@/server/inbox/send";
import { campaignAsset } from "./media";
import { sendTemplate } from "@/server/whatsapp/templates";
import { shareUrl } from "@/server/sales/shares";
import { candidates, CampaignError, enabled, senderRef, validateContent } from "./service";
type Target = {
  org: string;
  conv: string;
  name: string;
  sender: string;
  ref: string;
  lead: string | null;
  job: string;
};
export async function deliver(t: Target, c: Content) {
  return sendPrepared(t,await prepareCampaignMessage(t,c));
}
async function sendPrepared(t: Target, c: Content) {
  if (c.kind === "poll")
    return sendUazPoll(t.org, t.conv, t.ref, c.question, c.choices, c.multiple);
  if (c.kind === "media") {
    const asset = await campaignAsset(t.org, c.assetId);
    if (!asset) throw new CampaignError("O arquivo desta mensagem não está disponível.");
    return sendUazCampaignMedia(t.org, t.conv, t.ref, asset, c.caption);
  }
  if (c.kind === "meta")
    return sendTemplate({
      organizationId: t.org,
      conversationId: t.conv,
      templateId: c.model,
      variables: c.variables,
      campaignPhoneId: t.ref,
      cards: c.cards,
    });
  if (c.kind === "interactive")
    return sendUazInteractive(t.org, t.conv, c.data, t.ref);
  const text = c.body + "\n\nPara sair das campanhas, responda SAIR.";
  if (!c.actions && !c.booking)
    return sendText({
      organizationId: t.org,
      conversationId: t.conv,
      text,
      expectedUazInstance: t.ref,
    });
  const buttons: { type: "REPLY" | "URL"; text: string; id: string }[] =
    c.actions
      ? [
          { type: "REPLY", text: "Quero conversar", id: "equipe-" + t.job },
          {
            type: "REPLY",
            text: "Não tenho interesse",
            id: "encerrar-" + t.job,
          },
        ]
      : [];
  if (c.booking) {
    if (!t.lead)
      throw new CampaignError(
        "É necessária uma oferta para gerar o agendamento.",
      );
    const id = randomUUID();
    await getSql()`insert into sales_share(id,organization_id,lead_id,conversation_id,kind,title,expires_at) values(${id},${t.org},${t.lead},${t.conv},'booking','Reunião com a equipe',now()+interval '30 days')`;
    buttons.push({ type: "URL", text: "Agendar reunião", id: shareUrl(id) });
  }
  return sendUazInteractive(
    t.org,
    t.conv,
    interactiveSchema.parse({ type: "buttons", text, buttons }),
    t.ref,
  );
}
export async function dispatch() {
  const sql = getSql();
  // Uma queda entre o aceite do provedor e a gravação exige conferência manual.
  await sql`update wa_campaign_job set state='uncertain',detail='Confira a conversa antes de qualquer novo envio.' where state='sending' and claimed<now()-interval '15 minutes'`;
  await sql`update wa_campaign c set state='completed' where state='scheduled' and not exists(select 1 from wa_campaign_job j where j.campaign_id=c.id and j.state in ('pending','sending'))`;
  const [j] =
    await sql`with picked as (
      select j.id,j.campaign_id from wa_campaign_job j join wa_campaign c on c.id=j.campaign_id
      where j.state='pending' and j.due<=now() and c.state='scheduled' and c.cadence_job_id is null
        and wa_campaign_slot_open(c.spec->'deliveryRules',now(),c.last_dispatch_at,c.dispatch_day,c.dispatch_count)
        and (c.cadence_resume_at is null or c.cadence_resume_at<=now())
      order by j.due,j.id limit 1 for update of c,j skip locked
    ), reserved as (
      update wa_campaign c set cadence_job_id=p.id from picked p
      where c.id=p.campaign_id and c.cadence_job_id is null returning p.id
    )
    update wa_campaign_job j set state='sending',claimed=now() from reserved r where j.id=r.id returning j.*`;
  if (!j) return false;
  let attempted = false;
  let ticket: string | null = null;
  try {
    const [r] =
      await sql`select c.spec::text spec,c.sender_ref,c.name title,c.state,p.name,p.wa_identity,p.phone,p.archived_at,a.allowed from wa_campaign c left join contact p on p.id=${j.contact_id} and p.organization_id=c.organization_id left join lateral (select bool_and(w.allowed) allowed from wa_marketing_permission w where w.organization_id=c.organization_id and w.phone=any(${whatsappNumbers(j.phone)}::text[])) a on true where c.id=${j.campaign_id} and c.organization_id=${j.organization_id}`;
    if (
      !r ||
      !r.allowed ||
      r.archived_at ||
      r.phone?.replace(/\D/g, "") !== j.phone
    )
      throw new CampaignError("Contato indisponível ou sem autorização.");
    if (r.state === "paused") {
      await sql`update wa_campaign_job set state='pending' where id=${j.id}`;
      return true;
    }
    const [prospect] = await sql`select o.mode, o.id, o.specialist_id, o.specialist_revision, o.search_id, o.company_id, p.status, sm.module, cfg.enabled as auto_enabled, cfg.sender as auto_sender,
      cfg.template_id as auto_template, exists(select 1 from message m join conversation cv on cv.id=m.conversation_id
         where cv.organization_id=o.organization_id and cv.contact_id=${j.contact_id} and m.direction='in' and m.created_at>=o.updated_at) as answered
      from prospect_outreach o join prospect_company p on p.id=o.company_id and p.organization_id=o.organization_id
      left join settings_module sm on sm.organization_id=o.organization_id and sm.module='prospecting'
      left join prospect_policy cfg on cfg.organization_id=o.organization_id where o.organization_id=${j.organization_id} and o.campaign_id=${j.campaign_id}`;
    if (prospect && (!prospect.module || prospect.status === "discarded" || prospect.answered ||
      (prospect.mode === "auto" && (!prospect.auto_enabled || prospect.auto_sender !== JSON.parse(r.spec).sender ||
        (prospect.auto_sender === "meta" && prospect.auto_template !== JSON.parse(r.spec).first.model))))) {
      throw new CampaignError("Abordagem suspensa. Confira o relacionamento e as regras de envio.");
    }
    if (r.state !== "scheduled" || (!prospect && !(await enabled(j.organization_id))))
      throw new CampaignError("Campanha indisponível.");
    const s = campaign.parse(JSON.parse(r.spec)),
      key = s.sender === "meta" ? "principal" : s.sender.slice(4);
    if (
      uazKey(r.wa_identity) !== key ||
      (await senderRef(j.organization_id, s.sender)) !== r.sender_ref
    )
      throw new CampaignError("A conexão mudou desde a programação.");
    const conv = (
      await getOrCreateConversation(j.organization_id, j.contact_id)
    ).id;
    const [blocked] =
      await sql`select 1 from conversation where id=${conv} and (is_test or channel<>'whatsapp')`;
    if (blocked) throw new CampaignError("Conversa incompatível.");
    if (j.step === 2) {
      const [replied] =
        await sql`select 1 from message m join wa_campaign_job first on first.campaign_id=${j.campaign_id} and first.phone=${j.phone} and first.step=1 where m.conversation_id=${conv} and m.direction='in' and m.created_at>=first.claimed limit 1`;
      if (replied) throw new CampaignError("O cliente já respondeu.");
    }
    await sql`update wa_campaign_job set conversation_id=${conv} where id=${j.id}`;
    const initial = j.variant === 1 ? s.first : s.alternatives?.[j.variant - 2]?.message;
    const c = j.step === 1 ? initial : s.follow;
    if (!c) throw new CampaignError("Etapa indisponível.");
    await validateContent(j.organization_id, s.sender, c);
    if (prospect?.mode === "auto") {
      const problem = await automaticRecipientProblem(sql, j.organization_id, prospect.company_id, j.contact_id, j.phone, j.campaign_id);
      if (problem) throw new CampaignError(problem);
    }
    const target = {
      org:j.organization_id, conv, name:r.name, sender:s.sender, ref:r.sender_ref, lead:j.lead_id, job:j.id,
    };
    const prepared = await prepareCampaignMessage(target,c);
    // Reserve the daily allowance at dispatch, including ambiguous provider outcomes.
    const [slot] = await sql`with instant as materialized (select clock_timestamp() as t)
      update wa_campaign c set last_dispatch_at=t,
        dispatch_day=(t at time zone 'America/Sao_Paulo')::date,
        dispatch_count=case when dispatch_day=(t at time zone 'America/Sao_Paulo')::date then dispatch_count+1 else 1 end
      from instant where c.id=${j.campaign_id} and c.organization_id=${j.organization_id}
        and c.cadence_job_id=${j.id} and c.state='scheduled'
        and wa_campaign_slot_open(c.spec->'deliveryRules',t,c.last_dispatch_at,c.dispatch_day,c.dispatch_count)
      returning c.id`;
    if (!slot) {
      await sql`update wa_campaign_job set state='pending' where id=${j.id} and state='sending'`;
      return true;
    }
    if (s.reactivation) {
      const [fresh] = await candidates(j.organization_id, s.sender, s.filters, [j.contact_id], undefined, sql, s.reactivation, j.id);
      if (j.step!==1 || !fresh?.allowed || fresh.reason || fresh.phone!==j.phone || fresh.conversation!==conv ||
        !(await enabled(j.organization_id)) || (await senderRef(j.organization_id,s.sender))!==r.sender_ref)
        throw new CampaignError(fresh?.reason || "O contato não atende mais às regras de reativação.");
    }
    if (j.prospect_cadence && !(await canDispatchCadence(j.organization_id,j.campaign_id,"whatsapp",j.phone)))
      throw new CampaignError("Cadência interrompida. Confira a ficha e as permissões.");
    if (prospect?.mode === "auto") {
      await verifyMissionActive(j.organization_id, prospect.search_id);
      ticket = await verifySend(j.organization_id, prospect.id, prospect.specialist_id, prospect.specialist_revision, true);
    }
    const [audience] = await sql`select crm_label_audience(${j.organization_id},${j.contact_id},${s.filters.label??null}::uuid,${s.filters.segment??null}::uuid) as eligible`;
    if (!audience?.eligible) throw new CampaignError("Contato bloqueado por etiqueta ou fora do público selecionado.");
    attempted = true;
    const { messageId } = await sendPrepared(target, prepared);
    await sql.begin(async (tx) => {
      if (ticket) await finishAutonomy(ticket, "done", tx);
      await tx`update wa_campaign_job set state='sent',message_id=${messageId},sent=now() where id=${j.id}`;
      await tx`insert into conversation_note(id,organization_id,conversation_id,texto) values(${randomUUID()},${j.organization_id},${conv},${"Campanha · " + r.title + (j.step === 2 ? " · Retorno" : "")})`;
      if (j.step === 1 && s.follow)
        await tx`insert into wa_campaign_job(id,organization_id,campaign_id,contact_id,conversation_id,phone,name,lead_id,step,variant,due) values(${randomUUID()},${j.organization_id},${j.campaign_id},${j.contact_id},${conv},${j.phone},${j.name},${j.lead_id},2,${j.variant},now()+${s.hours}::int*interval '1 hour') on conflict do nothing`;
    });
  } catch (e) {
    const rejection = attempted && e instanceof SendError && e.providerRejectionStatus;
    const state = rejection ? "failed" : attempted ? "uncertain" : "skipped";
    const detail = rejection ? `Envio recusado pelo provedor (HTTP ${rejection}).`
      : e instanceof CampaignError || e instanceof OutreachError ? e.message
      : attempted ? "Envio sem confirmação. Confira a conversa." : "Não foi possível preparar o envio.";
    await sql`update wa_campaign_job set state=${state},detail=${detail},message_id=${rejection && e instanceof SendError ? e.messageId ?? null : null} where id=${j.id}`;
    if (ticket) await finishAutonomy(ticket, state === "uncertain" ? "review" : "failed");
  }
  return true;
}
let running = false;
export function startCampaigns() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  setInterval(async () => {
    if (running) return;
    running = true;
    try {
      for (let n = 0; n < 8 && (await dispatch()); n++) {}
    } catch {
      console.error("[campanhas] Fila indisponível.");
    } finally {
      running = false;
    }
  }, 5000).unref();
}
