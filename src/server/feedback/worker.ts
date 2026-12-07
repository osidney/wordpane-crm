import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation, readCrmAccess } from "@/server/access/scope";
import { SendError, prepareSend, sendFeedbackList } from "@/server/inbox/send";
import { countVariables, sendTemplate } from "@/server/whatsapp/templates";
import { feedbackLink, feedbackSettings } from "./service";

export async function feedbackTemplates(org: string) {
  const templates = await getSql()<{id:string;name:string;language:string;body:string}[]>`select id,name,language,body
    from template where organization_id=${org} and status='approved' and upper(category)='UTILITY' order by name,language`;
  return templates.filter(template => countVariables(template.body) === 1)
    .map(({id,name,language})=>({id,name,language}));
}

async function processFeedback() {
  const pg = getSql();
  await pg`update support_feedback set state='uncertain',error='Confirmação de envio indisponível.'
    where state='sending' and claimed_at < now() - interval '5 minutes'`;
  const [job] = await pg<{id:string;organization_id:string;conversation_id:string;requested_by:string|null}[]>`
    update support_feedback set state='sending',claimed_at=now()
    where id=(select id from support_feedback where state='pending' and send_at<=now()
      order by send_at,id limit 1 for update skip locked)
    returning id,organization_id,conversation_id,requested_by`;
  if (!job) return;
  const org = job.organization_id;
  let state: "sent" | "cancelled" | "failed" | "uncertain" = "cancelled";
  let reason: string | null = null;
  let attempted = false;
  try {
    const config = await feedbackSettings(org);
    const [live] = await pg`select m.role,c.id from support_feedback f join conversation c on c.id=f.conversation_id
      join contact co on co.id=c.contact_id and co.organization_id=c.organization_id
      join member m on m.user_id=f.requested_by and m.organization_id=f.organization_id
      where f.id=${job.id} and c.organization_id=${org} and not c.is_test and c.archived
        and c.feedback_closed_at=f.closed_at and f.expires_at>now() and c.channel='whatsapp'
        and crm_contact_connection(co.channel,co.wa_identity)=f.connection_key
        and (c.last_inbound_at is null or c.last_inbound_at<=f.closed_at)`;
    if (config && live && job.requested_by) {
      const access = live.role === "owner" ? undefined : await readCrmAccess(org,job.requested_by);
      const session = { organizationId:org, userId:job.requested_by, role:String(live.role), access };
      if (canUseModule(session,"inbox",true) && await canReadConversation(session,job.conversation_id)) {
        const link = feedbackLink(job.id);
        const body = `${config.question}\n\nPara avaliar pelo link ou deixar um comentário: ${link}`;
        try {
          attempted = true;
          await sendFeedbackList(org,job.conversation_id,job.id,body);
        } catch (error) {
          if (!(error instanceof SendError) || error.code !== "window_closed") throw error;
          attempted = false;
          const target = await prepareSend(job.conversation_id,org,false,true);
          if (target.uazapi || !config.templateId || !(await feedbackTemplates(org)).some(t => t.id === config.templateId)) throw error;
          attempted = true;
          await sendTemplate({organizationId:org,conversationId:job.conversation_id,templateId:config.templateId,
            variables:[link],feedbackInvite:true});
        }
        state = "sent";
      }
    }
  } catch (error) {
    const rejected = error instanceof SendError && (error.providerRejectionStatus !== undefined ||
      ["window_closed","reconnect_required","not_connected","sandbox_violation"].includes(error.code));
    state = attempted && !rejected ? "uncertain" : "failed";
    reason = error instanceof SendError && error.code === "window_closed"
      ? "Janela de atendimento encerrada e sem modelo de avaliação disponível nesta conexão."
      : state === "uncertain" ? "O envio não pôde ser confirmado." : "Não foi possível enviar pela conexão selecionada.";
  }
  await pg`update support_feedback set state=${state},error=${reason},sent_at=case when ${state}='sent' then now() else sent_at end
    where id=${job.id} and state='sending'`;
}

export function startFeedbackWorker() {
  let busy = false;
  setInterval(() => {
    if (busy) return;
    busy = true;
    void processFeedback().catch(() => { console.warn("[avaliações] falha ao verificar a fila"); })
      .finally(() => { busy = false; });
  }, 3000).unref();
}
