import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { parseBody, apiError } from "@/lib/api";
import { reminderDefaults, reminderSettings } from "@/lib/billing-reminders";
import { billingRoute } from "@/server/asaas/access";
import { recurringSenders as senders } from "@/server/asaas/subscriptions";
const rule = schema.reminderRule;
export const GET = billingRoute(async (session) => {
  const org = session.organizationId;
  const [[row], channels, history] = await Promise.all([
    getDb().select().from(rule).where(scoped(rule.organizationId, org)),
    senders(org),
    getSql()`select * from (
      select c.id, c.description, l.phase, l.status, l.created_at as at, 'Avulsa' as kind from billing_reminder_log l
      join asaas_charge c on c.id=l.charge_id where c.organization_id=${org}
      union all
      select payment_id as id, 'Fatura ' || payment_id as description, phase,status,created_at as at,'Assinatura' as kind
      from recurring_reminder_log where organization_id=${org} and environment='production'
    ) attempts order by at desc limit 15`,
  ]);
  return Response.json({
    settings: { ...reminderDefaults, ...row?.settings },
    channels,
    history,
  });
});
export const PUT = billingRoute(async (session, req: Request) => {
  const input = await parseBody(req, reminderSettings);
  if (!input.ok) return input.response;
  const settings = input.data;
  if (
    settings.recurringEnabled &&
    !(await senders(session.organizationId)).some(
      (channel) => channel.id === settings.recurringSender,
    )
  ) {
    return apiError(
      422,
      "invalid_sender",
      "Escolha uma conexão de WhatsApp ativa para os lembretes de assinaturas.",
    );
  }
  await getDb()
    .insert(rule)
    .values({ organizationId: session.organizationId, settings })
    .onConflictDoUpdate({
      target: rule.organizationId,
      set: { settings },
    });
  return Response.json({ ok: true });
});
