import Link from "next/link";
import { ListChecks, ArrowRight } from "lucide-react";
import { getSql } from "@/lib/db";
import { managers, type Finding } from "@/lib/management";
import s from "./day.module.css";

export async function ManagementDay({
  org,
  owner,
  member,
  personal,
}: {
  org: string;
  owner: boolean;
  member: string;
  personal: boolean;
}) {
  const sql = getSql();
  const [space] =
    await sql`select paused,last_scan,briefs->>'director' summary from management_space where organization_id=${org} and last_scan is not null`;
  if (!space) return null;
  if (!owner) {
    if (space.paused || !personal || !member) return null;
    const [task] =
      await sql`select id,title,priority from crm_task t where organization_id=${org} and status='open' and (assignee_id=${member} or ${member}=any(coassignee_ids)) and due_at<=now() and exists(select from management_policy p where p.organization_id=t.organization_id and manager='productivity' and next_run is not null and (settings->>'level')::int>=1) order by priority desc,due_at limit 1`;
    if (!task) return null;
    return (
      <Link href={"/tarefas/" + task.id} className={s.strip}>
        <ListChecks size={18} />
        <span>
          <strong>Orientação de produtividade</strong> · {task.title}
          <small>
            {task.priority >= 2
              ? "Tarefa importante em atraso. Confirme o bloqueio e defina a próxima entrega."
              : "Confira se o prazo ainda vale e se é necessário delegar."}
          </small>
        </span>
        <ArrowRight size={16} />
      </Link>
    );
  }
  const rows = await sql<
    { finding: Finding }[]
  >`select finding from management_item where organization_id=${org} and status='open' order by (finding->>'severity')::int desc,created_at limit 3`;
  const pendingTasks =
    !personal || !member
      ? []
      : await sql`select t.id,t.title,i.manager from management_item i
    join crm_task t on t.organization_id=i.organization_id and t.id::text=i.effect->>'id'
    join settings_module m on m.organization_id=t.organization_id and m.module='tasks'
    where i.organization_id=${org} and i.status='done' and i.effect->>'action' in ('task','followup')
    and t.status='open' and (t.creator_id=${member} or t.assignee_id=${member} or ${member}=any(t.coassignee_ids))
    order by t.due_at,t.priority desc,t.id limit 3`;
  const [totals] =
    await sql`select count(*) filter(where created_at>=now()-interval '7 days') as week_total,count(*) as month_total from management_log where organization_id=${org} and executed and created_at>=now()-interval '30 days'`;
  return (
    <details className={s.day}>
      <summary>
        <ListChecks size={18} /> Plano dos gestores{" "}
        {space.paused ? "· Gestão pausada" : ""}
      </summary>
      <small>
        Ações executadas em 7 dias · {totals?.week_total} — Em 30 dias ·{" "}
        {totals?.month_total}
      </small>
      {space.summary && <p>{space.summary}</p>}
      {rows.map(({ finding: f }: { finding: Finding }, i) => (
        <Link key={i} className={s.strip} href={f.href}>
          <span>
            <strong>{managers[f.manager]}</strong> · {f.title}
            <small>{f.detail}</small>
          </span>
          <ArrowRight size={16} />
        </Link>
      ))}
      {pendingTasks.length > 0 && (
        <p>
          <strong>Tarefas criadas pelos gestores</strong>
        </p>
      )}
      {pendingTasks.map((t) => (
        <Link
          key={t.id}
          className={s.strip}
          href={"/tarefas/" + encodeURIComponent(t.id)}
        >
          <span>
            <strong>{managers[t.manager]}</strong> · {t.title}
            <small>Abrir tarefa e acompanhar o prazo</small>
          </span>
          <ArrowRight size={16} />
        </Link>
      ))}
      <Link className={s.more} href="/agent/gestao">
        Revisar gestão autônoma →
      </Link>
    </details>
  );
}
