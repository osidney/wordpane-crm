import { goalFindings } from "./progress";
import { sql } from "drizzle-orm";
import type { Finding } from "@/lib/management";
import type { Channel } from "@/lib/channels";
import { getDb, getSql } from "@/lib/db";
import { slaClock, slaTarget } from "@/lib/sla";
import { slaFor, slaSchedule } from "@/server/sla/settings";
import { slaCycleStart } from "@/server/sla/response";

// A triagem opera apenas sobre cadastros existentes. Uma meta explícita sem
// termos reconhecidos não pode ampliar a fila para todas as empresas.
export function prospectGoal(goal: string) {
  const text = goal
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim();
  const city =
    text.match(/\bcidade\s*:\s*([^;,.]+)/)?.[1] ??
    text.match(/\b(?:em|na cidade de)\s+([^;,.]+)/)?.[1] ??
    "";
  const sector =
    text.match(/\bsegmento\s*:\s*([^;,.]+)/)?.[1] ??
    text.split(/\b(?:em|na cidade de|cidade:)\s+/)[0];
  const stop = new Set(
    "para pela pelo novos novas novo nova clientes cliente pessoas empresas empresa captar prospectar leads mais vender conquistar quero buscar cidade segmento mensal por mes contatos gerar encontrar oportunidades abordar qualificar priorizando priorizar".split(
      " ",
    ),
  );
  const terms = [
    ...new Set(
      (sector?.match(/[a-z]{4,}/g) ?? [])
        .filter((t) => !stop.has(t))
        .map((t) => t.replace(/s$/, "")),
    ),
  ];
  return { city: city.trim().replace(/\s+/g, " "), terms };
}

export function overdueTask(id: string, priority: number): Finding {
  const low = priority < 2;
  return {
    manager: "productivity",
    code: low ? "urgent-priority" : "urgent-plan",
    source: id,
    href: "/tarefas/" + encodeURIComponent(id),
    title: low
      ? "Reavaliar prioridade da tarefa atrasada"
      : "Replanejar tarefa importante em atraso",
    detail: low
      ? "O prazo passou e a prioridade é baixa ou indefinida. Elevar para média move a tarefa de Delegar para Fazer agora."
      : "A tarefa já está em Fazer agora. Verifique impedimentos e confirme o novo prazo.",
    severity: low ? 2 : 3,
    action: low ? "priority" : "review",
    ...(low ? { target: "2" } : {}),
  };
}

type Cycle = {
  id: string;
  channel: Channel;
  teams: string[];
  since: string | null;
  unassigned: boolean;
  name: string;
};
async function chats(org: string, member: string) {
  const config = await slaFor(org);
  const schedule = config?.businessHours ? await slaSchedule(org) : null;
  const clock = config
    ? slaClock(config, schedule?.timezone ?? "UTC", schedule?.week ?? {})
    : null;
  // Mesmo ciclo da caixa de entrada, inclusive transferências, pausas e horário útil.
  const rows = await getDb().execute<Cycle>(sql`
 select c.id,left(p.name,55) as name,c.channel,c.assignee_id is null as unassigned,coalesce(m.crm_groups,'{}') teams,${slaCycleStart("c")} as since
 from conversation c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 left join member m on m.id=c.assignee_id and m.organization_id=c.organization_id
 where c.organization_id=${org} and not c.is_test and not c.crm_confidential and not c.archived and p.archived_at is null
 and not(c.channel='whatsapp' and p.wa_identity ~ '@g[.]us$')
 and (c.last_inbound_at is not null or c.handoff_at is not null)
 and not exists(select from conversation_return r where r.organization_id=c.organization_id and r.conversation_id=c.id and r.due>now())
 order by since asc nulls last,c.id limit 12`);
  const out: Finding[] = [];
  for (const c of rows) {
    if (!c.since) continue;
    const start = new Date(c.since);
    const overdue =
      config &&
      clock &&
      clock.after(start, slaTarget(config, c.channel, c.teams)).getTime() <=
        Date.now();
    const href = "/inbox?conversation=" + encodeURIComponent(c.id);
    if (c.unassigned)
      out.push({
        manager: "support",
        code: "unassigned",
        source: c.id,
        href,
        severity: overdue ? 3 : 2,
        action: "assign",
        target: member,
        title: "Assumir conversa sem responsável · " + (c.name || c.channel),
        detail: overdue
          ? "O SLA venceu. Assuma a conversa e confira a última solicitação."
          : "Há uma solicitação aguardando resposta. Assuma a conversa para acompanhar o atendimento.",
      });
    else if (overdue)
      out.push({
        manager: "support",
        code: "sla",
        source: c.id,
        href,
        severity: 3,
        action: "task",
        title: "Atendimento fora do SLA · " + (c.name || c.channel),
        detail:
          "O prazo calculado para o canal e a equipe venceu. Verifique a última mensagem e combine um retorno.",
      });
    else if (Date.now() - start.getTime() >= 86400000)
      out.push({
        manager: "relationship",
        code: "waiting-day",
        source: c.id,
        href,
        severity: 2,
        action: "review",
        title:
          "Cliente aguarda há pelo menos um dia · " + (c.name || c.channel),
        detail:
          "Verifique o histórico e confirme se a solicitação ainda está aberta antes de retomar o contato.",
      });
  }
  return out;
}

// O painel é exclusivo do proprietário. Mesmo ele só vê as tarefas das quais participa.
export async function diagnose(
  org: string,
  memberId: string,
): Promise<Finding[]> {
  const pg = getSql();
  const [owner] =
    await pg`select id from member where id=${memberId} and organization_id=${org} and role='owner' and not team_invitation_pending`;
  if (!owner) throw Error("Acesso restrito ao proprietário.");
  const enabled = new Set(
    (
      await pg`select module from settings_module where organization_id=${org}`
    ).map((x) => x.module),
  );
  const found = await chats(org, memberId);
  const add = (
    manager: string,
    code: string,
    source: string,
    title: string,
    detail: string,
    href: string,
    severity: Finding["severity"],
    action: Finding["action"] = "review",
    target?: string,
  ) =>
    found.push({
      manager,
      code,
      source,
      title,
      detail,
      href,
      severity,
      action,
      ...(target ? { target } : {}),
    });
  const leadLink = (id: string) => "/pipeline?oferta=" + encodeURIComponent(id);
  if (enabled.has("tasks")) {
    const tasks =
      await pg`select id,priority,left(title,55) as name from crm_task where organization_id=${org} and status='open' and due_at<now()
 and (creator_id=${memberId} or assignee_id=${memberId} or ${memberId}=any(coassignee_ids))
 order by due_at,id limit 12`;
    for (const task of tasks) {
      const issue = overdueTask(task.id, task.priority);
      issue.title += " · " + task.name;
      found.push(issue);
    }
  }
  const pipeline = pg`from lead l join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
 join contact p on p.id=l.contact_id and p.organization_id=l.organization_id`;
  const open = pg`l.organization_id=${org} and l.removed_from_funnel_at is null and s.kind='open' and p.archived_at is null
 and not exists(select from conversation c where c.organization_id=l.organization_id and c.contact_id=l.contact_id and (c.is_test or c.crm_confidential))`;
  const advancing = new Set<string>();
  if (enabled.has("proposals")) {
    const moves =
      await pg`select l.id,t.id as target,a.id as proposal ${pipeline}
 join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='automatic'
 join pipeline_stage t on t.organization_id=f.organization_id and t.funnel_id=f.id and t.id=f.ai_accepted_stage and t.kind='open' and t.position>s.position
 join crm_proposal a on a.contact_id=l.contact_id and a.organization_id=l.organization_id and a.status='accepted' and a.accepted_at>=l.created_at
 where ${open} and not exists(select from funnel_proposal_stage_receipt r where r.organization_id=a.organization_id and r.proposal_id=a.id)
 and not exists(select from lead other where other.organization_id=l.organization_id and other.contact_id=l.contact_id and other.removed_from_funnel_at is null and other.id<>l.id)
 order by a.accepted_at desc,a.id limit 10`;
    for (const row of moves) {
      if (advancing.has(row.id)) continue;
      advancing.add(row.id);
      add(
        "sales",
        "accepted:" + row.proposal,
        row.id,
        "Avançar após aceite da proposta",
        "A proposta foi aceita e a oportunidade ainda está antes da etapa configurada no funil automático.",
        leadLink(row.id),
        2,
        "stage",
        row.target,
      );
    }
  }
  const cold =
    await pg`select l.id,left(p.name,55) as name,l.next_due is not null as late ${pipeline} where ${open}
 and (l.next_due<now() or (l.next_due is null and coalesce(l.last_activity_at,l.created_at)<now()-interval '7 days'))
 order by l.next_due,l.last_activity_at,l.id limit 10`;
  for (const row of cold)
    if (!advancing.has(row.id))
      add(
        "sales",
        "return",
        row.id,
        row.late
          ? "Retorno comercial atrasado · " + (row.name || row.id)
          : "Negociação sem próximo prazo · " + (row.name || row.id),
        row.late
          ? "O prazo da próxima ação venceu. Confira o histórico e planeje o retorno interno."
          : "Sem atividade há sete dias ou mais. Organize uma ação interna para revisar o interesse.",
        leadLink(row.id),
        row.late ? 3 : 2,
        "followup",
      );
  if (enabled.has("followup")) {
    const [stage] =
      await pg`select s.id,count(*)::int as total ${pipeline} where ${open} and l.next_due is null and not exists(select from followup_rule r where r.organization_id=l.organization_id and r.stage_id=s.id and r.active)
 group by s.id having count(*)>=3 order by total desc,s.id limit 1`;
    if (stage)
      add(
        "automation",
        "followup-gap",
        stage.id,
        "Revisar automação de retorno",
        stage.total +
          " negociações na mesma etapa não têm próximo prazo nem regra ativa. Confira o funil antes de configurar o acompanhamento.",
        "/follow-up",
        1,
      );
  }
  if (enabled.has("projects")) {
    for (const row of await pg`select m.id,m.project_id,left(m.title,55) as name from project_milestone m join agency_project p on p.organization_id=m.organization_id and p.id=m.project_id where m.organization_id=${org} and p.state in ('active','planned') and not m.done and m.due_date<current_date order by m.due_date,m.id limit 6`)
      add(
        "projects",
        "milestone",
        row.id,
        "Entrega de projeto em atraso · " + (row.name || row.id),
        "Confirme os bloqueios do marco e alinhe o novo prazo com a equipe.",
        "/projetos?projeto=" + encodeURIComponent(row.project_id),
        2,
        "task",
      );
  }
  if (enabled.has("prospecting")) {
    const [rule] =
      await pg`select settings->>'goal' goal,settings->'enabled'='true'::jsonb active from management_policy where organization_id=${org} and member_id=${memberId} and manager='prospecting'`;
    const goal = rule?.goal?.trim() ?? "";
    const { terms, city } = prospectGoal(goal);
    const targeted = !!goal;
    if (!targeted || (rule?.active && (terms.length || city))) {
      const segment = pg`regexp_split_to_array(translate(lower(coalesce(category,'')),'áàãâéêíóôõúç','aaaaeeiooouc'),'[^a-z]+')`;
      const matches = targeted
        ? pg`
        and (${city}='' or translate(lower(trim(city)),'áàãâéêíóôõúç','aaaaeeiooouc')=${city})
        and (${terms.length}::int=0 or ${segment} && ${pg.array(terms.flatMap((t) => [t, t + "s"]))}::text[])`
        : pg`and created_at<now()-interval '48 hours'`;
      const companies =
        await pg`select id,left(name,55) as name,left(category,45) as sector,left(city,40) as city from prospect_company
        where organization_id=${org} and status='new' and converted_at is null and next_due is null and lead_id is null
        and (owner_id is null or owner_id=${memberId}) and cadence_started_at is null ${matches}
        order by created_at,id limit 6`;
      for (const row of companies)
        add(
          "prospecting",
          "qualify",
          row.id,
          (targeted
            ? "Triagem pelo objetivo"
            : "Empresa aguardando qualificação") +
            " · " +
            (row.name || row.id),
          (targeted
            ? "Cadastro compatível com a meta (" +
              [row.sector, row.city].filter(Boolean).join(" · ") +
              "). "
            : "Pesquisa sem retorno agendado há pelo menos dois dias. ") +
            "Revise o perfil e as permissões de contato.",
          "/prospeccao?empresa=" + encodeURIComponent(row.id),
          targeted ? 2 : 1,
          "task",
        );
    }
  }
  if (enabled.has("tasks")) {
    const [repeat] =
      await pg`select count(*)::int total from crm_task where organization_id=${org} and creator_id=${memberId} and parent_id is null and series_id is null
    and created_at>=now()-interval '30 days' and not exists(select 1 from task_flow where organization_id=${org} and enabled_at is not null)
    having count(*)>=5`;
    if (repeat)
      add(
        "automation",
        "adopt-flows",
        memberId,
        "Avaliar modelos de tarefas",
        repeat.total +
          " tarefas principais fora de séries foram criadas por você em 30 dias e não há regra ativa. Procure rotinas repetidas em Modelos e automações.",
        "/tarefas",
        1,
      );
  }
  if (enabled.has("forms")) {
    const [volume] =
      await pg`select count(*)::int total ${pipeline} where ${open} and l.created_at>=now()-interval '30 days'
      and not exists(select 1 from form_hook where organization_id=${org} and published is not null) having count(*)>=3`;
    if (volume)
      add(
        "automation",
        "adopt-forms",
        org,
        "Avaliar formulário de captação",
        volume.total +
          " negociações abertas foram criadas nos últimos 30 dias e não há formulário nativo publicado. Avalie padronizar a entrada dos interessados.",
        "/formularios",
        1,
      );
  }
  if (enabled.has("asaas")) {
    for (const row of await pg`select a.id from asaas_charge a join conversation c on c.id=a.conversation_id and c.organization_id=a.organization_id where a.organization_id=${org} and not c.is_test and not c.crm_confidential and a.environment='production' and a.create_state='ready' and a.payment_status='OVERDUE' and a.payment_confirmed_at is null order by a.due_date,a.id limit 6`)
      add(
        "finance",
        "overdue",
        row.id,
        "Conferir cobrança vencida",
        "O CRM registra atraso. Concilie o pagamento no Financeiro antes de combinar qualquer retorno.",
        "/recorrencias",
        3,
      );
  }
  // Contatos de vendas concluídas sem nova interação e sem fila aberta.
  const dormant =
    await pg`select p.id,left(p.name,55) as name,max(c.last_message_at) as latest
    from contact p join conversation c on p.organization_id=c.organization_id and p.id=c.contact_id
    where p.organization_id=${org} and p.archived_at is null
      and exists(select from lead l join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id and st.kind='won' where l.organization_id=p.organization_id and l.contact_id=p.id and l.removed_from_funnel_at is null)
    group by p.id having bool_and(c.archived and not c.is_test and not c.crm_confidential) and max(c.last_message_at)<now()-interval '30 days'
    order by latest,p.id limit 6`;
  for (const p of dormant)
    add(
      "relationship",
      "dormant",
      p.id,
      "Revisar relacionamento · " + (p.name || p.id),
      "Venda ganha, conversas arquivadas e sem mensagens há 30 dias. Confira o histórico e a permissão antes de propor novo contato.",
      "/contacts",
      1,
    );
  if (enabled.has("commerce")) {
    for (const row of await pg`select id,state,left(snapshot->>'name',55) as name from commerce_contract where organization_id=${org} and ends_on>current_date and ((state='pending' and created_at<now()-interval '2 days') or (state='active' and ends_on<=current_date+30)) order by ends_on,id limit 6`) {
      const pending = row.state === "pending";
      add(
        "contracts",
        pending ? "signature" : "expiry",
        row.id,
        pending
          ? "Assinatura pendente há dois dias ou mais · " + row.name
          : "Vigência próxima do fim · " + row.name,
        pending
          ? "Confira se o gestor recebeu o link de assinatura e esclareça eventuais dúvidas."
          : "O contrato termina dentro de 30 dias. Revise a renovação antes de propor novas condições.",
        "/contratos",
        2,
        "task",
      );
    }
  }
  if (enabled.has("customer_portal")) {
    for (const row of await pg`select id,left(title,55) as name from customer_portal_request where organization_id=${org} and status='open' and task_id is null and created_at<now()-interval '1 day' order by created_at,id limit 6`)
      add(
        "success",
        "request",
        row.id,
        "Solicitação aberta no portal · " + (row.name || row.id),
        "Há mais de 24 horas sem tarefa vinculada. Verifique a solicitação e organize o atendimento.",
        "/atendimento-portal?solicitacao=" + encodeURIComponent(row.id),
        2,
        "task",
      );
  }
  if (enabled.has("calendar")) {
    for (const row of await pg`select id,left(title,55) as name from booking where organization_id=${org} and not is_test and status='agendada' and scheduled_at+duration_minutes*interval '1 minute'<now() order by scheduled_at desc,id limit 6`)
      add(
        "agenda",
        "attendance",
        row.id,
        "Conferir reunião com horário encerrado · " + (row.name || row.id),
        "O horário previsto passou e a reunião ainda consta como agendada. Confirme a realização antes de definir o próximo passo.",
        "/agenda",
        1,
      );
  }
  if (enabled.has("campaigns")) {
    for (const row of await pg`select campaign_id,count(*)::int as total from wa_campaign_job where organization_id=${org} and state in ('failed','uncertain') and due>=now()-interval '7 days' group by campaign_id order by total desc,campaign_id limit 5`)
      add(
        "marketing",
        "delivery",
        row.campaign_id,
        "Revisar entregas da campanha",
        row.total +
          " envio(s) com erro ou confirmação incerta nos últimos sete dias. Confira a entrega antes de repetir.",
        "/campanhas",
        2,
      );
  }
  for (const row of await pg`select i.turn_id,i.conversation_id from agent_incident i join conversation c on c.organization_id=i.organization_id and c.id=i.conversation_id where i.organization_id=${org} and not c.is_test and not c.crm_confidential and i.risk='alto' and i.resolved_at is null order by i.created_at,i.turn_id limit 6`)
    add(
      "quality",
      "incident",
      row.turn_id,
      "Auditoria apontou risco alto",
      "Revise a resposta e a orientação do agente antes de retomar o atendimento.",
      "/inbox?conversation=" + encodeURIComponent(row.conversation_id),
      3,
    );
  const [knowledge] =
    await pg`select id from agent_knowledge where organization_id=${org} and active limit 1`;
  if (!knowledge)
    add(
      "knowledge",
      "base",
      org,
      "Conferir base de conhecimento",
      "Não há fonte ativa na base dos agentes. Revise as fontes e teste respostas no laboratório.",
      "/agent",
      1,
    );
  if (enabled.has("tasks")) {
    found.push(...(await goalFindings(org)));
    const wins = await pg`select l.id,left(p.name,55) as name ${pipeline}
 where l.organization_id=${org} and s.kind='won' and p.archived_at is null and l.removed_from_funnel_at is null
 and not exists(select from conversation c where c.organization_id=l.organization_id and c.contact_id=l.contact_id and (c.is_test or c.crm_confidential))
 and exists(select from lead_stage_event e where e.organization_id=l.organization_id and e.lead_id=l.id and e.to_stage_kind='won' and e.occurred_at between now()-interval '7 days' and now())
 and not exists(select from management_item i where i.organization_id=l.organization_id and i.manager='onboarding' and i.finding->>'source'=l.id and i.status in ('done','undone','dismissed','failed'))
 order by l.id limit 12`;
    for (const lead of wins)
      add(
        "onboarding",
        "new-win",
        lead.id,
        "Organizar pós-venda · " + (lead.name || lead.id),
        "Venda ganha nos últimos sete dias. Confira o aceite, defina o responsável pela entrega e planeje o próximo passo interno.",
        leadLink(lead.id),
        2,
        "task",
      );
  }
  const critical = new Set(
    found.filter((f) => f.severity === 3).map((f) => f.manager),
  );
  if (critical.size >= 2)
    add(
      "director",
      "cross-risk",
      org,
      "Priorizar riscos em várias áreas",
      critical.size +
        " áreas apresentam pendências críticas. Combine os responsáveis e confira o plano do dia.",
      "/meu-dia",
      3,
    );
  return found.sort((a, b) => b.severity - a.severity);
}
