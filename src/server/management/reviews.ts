import type { Sql, TransactionSql } from "postgres";
import type { Finding } from "@/lib/management";

const areas = {
  projects: "projects",
  contracts: "commerce",
  services: "commerce",
  success: "customer_portal",
  academy: "academy",
  editorial: "marketing",
  ads: "marketing",
  agenda: "calendar",
  finance: "asaas",
  marketing: "campaigns",
} as const;
type Area = keyof typeof areas;

// Use the same eligibility conditions during diagnosis and inside the execution
// transaction. The second pass only locks the selected source.
async function read(
  db: Sql | TransactionSql,
  org: string,
  member: string,
  area: Area,
  selected?: Finding,
) {
  const findings: Finding[] = [];
  const add = (
    code: string,
    source: string,
    title: string,
    detail: string,
    href: string,
    severity: Finding["severity"] = 2,
  ) => {
    findings.push({
      manager: area,
      action: "task",
      code,
      source,
      title,
      detail,
      href,
      severity,
    });
  };
  const sim = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const lock = selected ? db`for share` : db``;
  const id = selected?.source ?? null;
  switch (area) {
    case "projects":
      for (const r of await db`select m.id,m.project_id,left(m.title,55) as name from project_milestone m join agency_project p on p.organization_id=m.organization_id and p.id=m.project_id
 where m.organization_id=${org} and p.state in ('active','planned') and not m.done and m.due_date<current_date and (${id}::text is null or m.id::text=${id}) order by m.due_date,m.id limit 6 ${lock}`)
        add(
          "milestone",
          r.id,
          "Entrega de projeto em atraso · " + (r.name || r.id),
          "Confirme os bloqueios do marco e alinhe o novo prazo com a equipe.",
          "/projetos?" +
            new URLSearchParams({ projeto: r.project_id, guia: "etapas" }) +
            "#etapa-" +
            encodeURIComponent(r.id),
        );
      break;
    case "contracts":
    case "services": {
      const requested = area === "services";
      for (const r of await db`select c.id,c.state,left(c.snapshot->>'name',55) as name from commerce_contract c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
 where c.organization_id=${org} and p.archived_at is null and c.ends_on>current_date and (${id}::text is null or c.id=${id})
 and ${requested ? db`c.state='requested' and c.created_at<now()-interval '1 day'` : db`((c.state='pending' and c.created_at<now()-interval '2 days') or (c.state='active' and c.ends_on<=current_date+30))`}
 order by c.ends_on,c.id limit 6 ${lock}`) {
        const pending = r.state === "pending";
        add(
          requested ? "order" : pending ? "signature" : "expiry",
          r.id,
          (requested
            ? "Contratação solicitada há mais de 24 horas"
            : pending
              ? "Assinatura pendente há dois dias ou mais"
              : "Vigência próxima do fim") +
            " · " +
            (r.name || r.id),
          requested
            ? "Confira o pedido e as condições do plano antes de liberar o contrato."
            : pending
              ? "Confira se o gestor recebeu o link de assinatura e esclareça eventuais dúvidas."
              : "O contrato termina dentro de 30 dias. Revise a renovação antes de propor novas condições.",
          "/contratos",
        );
      }
      break;
    }
    case "success":
      for (const r of await db`select r.id,left(r.title,55) as name from customer_portal_request r join contact c on c.organization_id=r.organization_id and c.id=r.contact_id
 where r.organization_id=${org} and c.archived_at is null and r.status='open' and r.task_id is null and r.created_at<now()-interval '1 day' and (${id}::text is null or r.id::text=${id}) order by r.created_at,r.id limit 6 ${selected ? db`for update of r` : db``}`)
        add(
          "request",
          r.id,
          "Solicitação aberta no portal · " + (r.name || r.id),
          "Há mais de 24 horas sem tarefa vinculada. Verifique a solicitação e organize o atendimento.",
          "/atendimento-portal?solicitacao=" + encodeURIComponent(r.id),
        );
      break;
    case "academy":
      for (const r of await db`select a.id,left(c.data->>'title',60) as title,a.ends_at::text as deadline from academy_grant a join academy_course c on a.organization_id=c.organization_id and c.id=a.course_id
 where a.organization_id=${org} and c.data->>'published'='true' and a.ends_at>now() and a.ends_at<=now()+interval '72 hours' and (a.starts_at is null or a.starts_at<=now())
 and exists(select 1 from settings_module where organization_id=${org} and module='customer_portal')
 and (a.service_id is not null or exists(select from customer_portal_member m where m.organization_id=a.organization_id and m.id=a.member_id and m.active))
 and (${id}::text is null or a.id::text=${id}) order by a.ends_at,a.id limit 6 ${lock}`)
        add(
          "access:" + r.deadline,
          r.id,
          "Acesso próximo do fim · " + r.title,
          "O acesso vence em até 72 horas. Confira a conclusão do curso e as condições da matrícula.",
          "/cursos?aba=acessos",
        );
      break;
    case "ads":
      for (const r of await db`select provider,account_id,left(name,55) as name from marketing_account where organization_id=${org} and enabled and nullif(sync_error,'') is not null
 and (${id}::text is null or provider||':'||account_id=${id}) order by synced_at nulls first,provider,account_id limit 6 ${lock}`)
        add(
          "sync",
          r.provider + ":" + r.account_id,
          "Conferir sincronização · " + r.name,
          "A conta registra erro de sincronização. Confira a conexão e a data da última coleta antes de avaliar os resultados.",
          "/marketing?" +
            new URLSearchParams({
              section: "accounts",
              provider: r.provider,
              account: r.account_id,
            }),
        );
      if(!selected || selected.code==="investment"){
        for(const r of await db`select a.provider,a.account_id,c.campaign_id,c.title,c.impressions,c.spend,a.currency
 from marketing_account a join lateral (
 select d.campaign_id,left(max(d.campaign_name),60) title,sum(d.impressions) impressions,round(sum(d.spend),2) spend
 from marketing_daily d where d.organization_id=a.organization_id and d.provider=a.provider and d.account_id=a.account_id
 and d.campaign_id<>'ungrouped' and d.day between (now() at time zone a.timezone)::date-7 and (now() at time zone a.timezone)::date-1
 and (${id}::text is null or 'ads:'||a.provider||':'||a.account_id||':'||d.campaign_id=${id})
 group by d.campaign_id having sum(d.spend)>0 and sum(d.impressions)>=1000 and sum(d.clicks)=0
 ) c on true where a.organization_id=${org} and a.enabled and a.sync_error is null and a.synced_at>now()-interval '24 hours'
 order by c.spend desc,a.provider,a.account_id,c.campaign_id limit 5 ${selected?db`for share of a`:db``}`)
          add("investment","ads:"+r.provider+":"+r.account_id+":"+r.campaign_id,
            "Investimento sem cliques · "+r.title,
            r.currency+" "+r.spend+" e "+r.impressions+" impressões sem cliques nos últimos sete dias completos. Confira o objetivo, o criativo e a medição antes de ajustar a verba.",
            "/marketing?"+new URLSearchParams({section:"especialista",provider:r.provider,account:r.account_id,currency:r.currency}))
      }
      if(!selected || selected.code==="guard"){
        for(const r of await db`select id,left(campaign_name,60) title,provider,account_id,currency from marketing_paid_guard
 where organization_id=${org} and state='review' and changed_at>=now()-interval '7 days' and (${id}::text is null or id::text=${id}) order by changed_at desc,id limit 5 ${lock}`)
          add("guard",r.id,"Conferir pausa da campanha · "+r.title,
          "A proteção requer verificação. Confira o histórico e o estado na plataforma antes de repetir a operação.",
          "/marketing?"+new URLSearchParams({section:"especialista",provider:r.provider,account:r.account_id,currency:r.currency}),3)
      }
      break;
    case "editorial": {
      const url = (keyId: string, kind: string, value: string) =>
        "/redes-sociais?" +
        new URLSearchParams({
          keyId,
          [kind]: value,
          section: kind === "post" ? "biblioteca" : "equipe",
        });
      if (!selected || selected.code === "post")
        for (const r of await db`select p.id,p.key_id,left(coalesce(nullif(p.document->>'title',''),p.document->>'caption'),55) as name from marketing_social_post p
 join member m on m.organization_id=p.organization_id and m.user_id=p.owner_id and m.id=${member}
 where p.organization_id=${org} and p.simulation=${sim} and p.state in ('partial','failed','unknown','client_changes') and (${id}::text is null or p.id::text=${id}) order by p.created_at desc,p.id limit 6 ${lock}`)
          add(
            "post",
            r.id,
            "Revisar publicação · " + (r.name || r.id),
            "Confira os destinos e as solicitações de ajuste antes de reenviar. A tarefa não publica conteúdo.",
            url(r.key_id, "post", r.id),
          );
      if (!selected || selected.code === "job")
        for (const r of await db`select j.id,j.key_id,left(j.brief,55) as name from marketing_social_job j join member m on m.organization_id=j.organization_id and m.user_id=j.owner_id and m.id=${member}
 where j.organization_id=${org} and j.simulation=${sim} and j.status in ('review','blocked','expired') and (${id}::text is null or j.id::text=${id})
 and not exists(select from marketing_social_post p where p.organization_id=j.organization_id and p.id=j.post_id and p.simulation=j.simulation and p.state in ('partial','failed','unknown','client_changes','scheduled','published'))
 order by j.scheduled desc,j.id limit 6 ${lock}`)
          add(
            "job",
            r.id,
            "Pauta editorial pendente · " + r.name,
            "Confira as contas de destino, a arte e o horário da pauta antes de reprogramar.",
            url(r.key_id, "job", r.id),
          );
      break;
    }
    case "finance":
      for (const r of await db`select a.id,left(p.name,55) as name from asaas_charge a join conversation c on c.id=a.conversation_id and c.organization_id=a.organization_id join contact p on p.organization_id=c.organization_id and p.id=c.contact_id where p.archived_at is null and a.organization_id=${org} and not c.is_test and not c.crm_confidential and a.environment='production' and a.create_state='ready' and a.payment_status='OVERDUE' and a.payment_confirmed_at is null and (${id}::text is null or a.id::text=${id}) order by a.due_date,a.id limit 6 ${lock}`)
        add(
          "overdue",
          r.id,
          "Conferir cobrança vencida · " + (r.name || r.id),
          "O CRM registra atraso. Concilie o pagamento no Financeiro antes de combinar qualquer retorno.",
          "/recorrencias?situacao=overdue&busca=" +
            encodeURIComponent(r.name || ""),
          3,
        );
      break;
    case "agenda":
      for (const r of await db`select id,left(title,55) as name,to_char(scheduled_at at time zone coalesce((select timezone from calendar_settings where organization_id=${org} limit 1),'America/Sao_Paulo'),'YYYY-MM-DD') as day from booking b where organization_id=${org} and not is_test and kind='session' and status='agendada' and scheduled_at+duration_minutes*interval '1 minute'<now()
 and not exists(select from conversation c where c.organization_id=b.organization_id and c.id=b.conversation_id and (c.is_test or c.crm_confidential)) and (${id}::text is null or id::text=${id}) order by scheduled_at desc,id limit 6 ${lock}`)
        add(
          "attendance",
          r.id,
          "Conferir reunião com horário encerrado · " + (r.name || r.id),
          "O horário previsto passou e a reunião ainda consta como agendada. Confirme a realização antes de definir o próximo passo.",
          "/agenda?vista=dia&tipo=meet&data=" + r.day,
          1,
        );
      break;
    case "marketing":
      for (const r of await db`select campaign_id,count(*)::int as total from wa_campaign_job where organization_id=${org} and state in ('failed','uncertain') and due>=now()-interval '7 days' and (${id}::text is null or campaign_id::text=${id}) group by campaign_id order by total desc,campaign_id limit 5`)
        add(
          "delivery",
          r.campaign_id,
          "Revisar entregas da campanha",
          r.total +
            " envio(s) com erro ou confirmação incerta nos últimos sete dias. Confira a entrega antes de repetir.",
          "/campanhas?campanha=" + encodeURIComponent(r.campaign_id),
        );
  }
  return findings;
}
export async function diagnoseReviews(
  db: Sql,
  org: string,
  member: string,
  enabled: Set<string>,
) {
  const result: Finding[] = [];
  for (const area of Object.keys(areas) as Area[])
    if (enabled.has(areas[area])) {
      const rows = await read(db, org, member, area);
      for (const row of rows)
        result.push(enabled.has("tasks") ? row : { ...row, action: "review" });
    }
  return result;
}
export async function verifyReview(
  tx: TransactionSql,
  org: string,
  member: string,
  f: Finding,
) {
  if (!Object.hasOwn(areas, f.manager)) return;
  const area = f.manager as Area;
  const [active] =
    await tx`select 1 from settings_module where organization_id=${org} and module=${areas[area]} for share`;
  if (!active) throw Error("Módulo desativado.");
  const [source] = await read(tx, org, member, area, f);
  if (
    !source ||
    source.code !== f.code ||
    source.source !== f.source ||
    source.title !== f.title ||
    source.detail !== f.detail ||
    source.href !== f.href ||
    source.severity !== f.severity
  )
    throw Error("Origem alterada.");
}
