import { getSql } from "@/lib/db";
import { commerceViewer } from "@/server/commerce/admin";
import { bill, applyPayments, stopRecurring } from "@/server/commerce/billing";
import { asaasEnabled, connection } from "@/server/asaas/access";
import { BillingError } from "@/server/asaas/client";
import { amount, cycleLabels, type PlanData } from "@/lib/commerce";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { todayInBrazil } from "@/server/asaas/types";
import { ReceiptText } from "lucide-react";

async function gateway(org: string) {
  if (!asaasEnabled() || process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    return null;
  return (await connection(org))?.environment ?? null;
}
const days = [60, 30, 15, 7, 0];
async function save(form: FormData) {
  "use server";
  const user = await commerceViewer();
  if (!user) return;
  const org = user.organizationId,
    env = await gateway(org),
    sql = getSql();
  if (form.get("org") !== org) return;
  const opt = form.has("auto") && env && form.get("env") === env;
  const reminders = days.filter((d) => form.has("d" + d));
  await sql`insert into commerce_rules(organization_id,auto_from,environment,reminders) values(${org},case when ${!!opt} then now() end,${env},${reminders}::int[]) on conflict(organization_id) do update set environment=excluded.environment,auto_from=case when excluded.auto_from is not null and commerce_rules.environment=excluded.environment then coalesce(commerce_rules.auto_from,excluded.auto_from) else excluded.auto_from end,reminders=excluded.reminders`;
  revalidatePath("/contratos");
  redirect("/contratos?financeiro=salvo#financeiro");
}
async function run(form: FormData) {
  "use server";
  const user = await commerceViewer();
  if (!user) return;
  const org = user.organizationId,
    env = await gateway(org);
  if (!env || form.get("env") !== env || form.get("org") !== org) return;
  if (
    (form.get("action") === "stop" && !form.has("confirmStop")) ||
    (form.get("action") === "create" && !form.has("confirm"))
  )
    redirect("/contratos?financeiro=autorizar#financeiro");
  let result = "conferido";
  try {
    if (form.get("action") === "stop") {
      await stopRecurring(org, String(form.get("id")), env);
      result = "encerrado";
    } else {
      const create = form.get("action") === "create";

      await bill(org, String(form.get("id")), env, create);
      await applyPayments(org);
    }
  } catch (e) {
    result =
      e instanceof BillingError && e.message.includes("faturamento")
        ? "cadastro"
        : "revisar";
  }
  revalidatePath("/contratos");
  redirect("/contratos?financeiro=" + result + "#financeiro");
}
export async function BillingPanel({
  org,
  feedback,
}: {
  org: string;
  feedback?: string;
}) {
  const sql = getSql(),
    env = await gateway(org);
  const [rule] =
    await sql`select * from commerce_rules where organization_id=${org}`;
  const list = await sql`select c.id,c.snapshot,c.state,c.ends_on::text,p.name,
 (select json_agg(json_build_object('state',o.state,'part',o.part,'note',o.note,'ref',o.id,'provider',o.provider_id,'recurring',o.recurring,'paid',exists(select from commerce_bill b where b.organization_id=o.organization_id and b.order_id=o.id and b.status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')))) from commerce_order o where o.organization_id=c.organization_id and o.contract_id=c.id and o.environment=${env}) orders
 from commerce_contract c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id where c.organization_id=${org} and c.accepted_at is not null and c.external_id is null and (c.parent_id is null or c.is_renewal) order by c.accepted_at desc`;
  const label =
    env === "production"
      ? "Produção"
      : env === "sandbox"
        ? "Homologação"
        : "Indisponível";
  const ctx = (
    <>
      <input type="hidden" name="org" value={org} />
      <input type="hidden" name="env" value={env ?? ""} />
    </>
  );
  const messages: Record<string, string> = {
    autorizar: "Marque a confirmação da operação para continuar.",
    encerrado: "Assinatura encerrada. Confira as parcelas anteriores no Asaas.",
    salvo: "Preferências salvas.",
    conferido: "Consulta concluída. Confira as situações abaixo.",
    cadastro: "Complete os dados de faturamento do cliente.",
    revisar:
      "Confira os dados do pagador, o ambiente e a referência no Asaas antes de continuar.",
  };
  return (
    <details
      id="financeiro"
      open={!!feedback}
      className="rounded-2xl border p-4 text-sm"
    >
      <summary className="cursor-pointer font-semibold">
        <ReceiptText size={17} className="mx-2 inline" />
        Cobranças e lembretes · {list.length}
      </summary>
      {feedback && (
        <p role="status" className="mt-3 font-medium">
          {messages[feedback]}
        </p>
      )}
      <form action={save} className="my-4 grid gap-3">
        {ctx}
        <strong>Asaas · {label}</strong>
        {env ? (
          <label>
            <input
              type="checkbox"
              name="auto"
              defaultChecked={!!rule?.auto_from && env === rule.environment}
            />{" "}
            Gerar cobranças para novos aceites em {label.toLowerCase()}
          </label>
        ) : (
          <p>
            O envio exige uma conta Asaas ativa e fica bloqueado na demonstração
            local.
          </p>
        )}
        <p>
          O cliente escolhe a forma de pagamento. A implantação é cobrada à
          parte. Contratos vinculados a serviços externos e aditivos ficam fora
          da cobrança automática.
        </p>
        <fieldset>
          <legend className="mb-2 font-medium">
            Criar tarefas de renovação para o proprietário
          </legend>
          <div className="flex flex-wrap gap-4">
            {days.map((d) => (
              <label key={d}>
                <input
                  name={"d" + d}
                  type="checkbox"
                  defaultChecked={rule?.reminders?.includes(d)}
                />{" "}
                {d ? d + " dias antes" : "No término"}
              </label>
            ))}
          </div>
        </fieldset>
        <button className="justify-self-end rounded-full border px-4 py-2 font-semibold">
          Salvar preferências
        </button>
      </form>
      <div className="max-h-96 overflow-y-auto">
        {list.map((r) => {
          const plan: PlanData = r.snapshot;
          const orders: {
            state: string;
            part: string;
            note: string;
            ref: string;
            provider: string;
            recurring: boolean;
            paid: boolean;
          }[] = r.orders ?? [];
          const labels: Record<string, string> = {
            ready: "Criada",
            review: "Revisar",
            checking: "Consultando",
            creating: "Em criação",
            closed: "Encerrada",
            rejected: "Revisar cadastro",
          };
          const ended =
            !["accepted", "active"].includes(r.state) ||
            r.ends_on <= todayInBrazil();
          return (
            <form
              key={r.id}
              action={run}
              className="grid gap-2 border-t py-3 break-words"
            >
              {ctx}
              <input type="hidden" name="id" value={r.id} />
              <strong>
                {r.name} · {plan.name} · {r.id.slice(0, 8)}
              </strong>
              <p>
                {amount(plan.price)} · {cycleLabels[plan.cycle]}
                {plan.setup ? " + implantação de " + amount(plan.setup) : ""}
              </p>
              {orders.map((o) => (
                <p key={o.ref}>
                  {o.part === "setup" ? "Implantação" : "Serviço"} ·{" "}
                  {labels[o.state]}
                  {o.paid ? " · Pagamento registrado" : ""} ·{" "}
                  {o.provider || "crm-contract:" + o.ref} {o.note}
                </p>
              ))}
              {ended &&
                orders.some((o) => o.recurring && o.state !== "closed") && (
                  <strong>
                    Confira e encerre a assinatura no Asaas. O encerramento no
                    CRM não interrompe cobranças já geradas.
                  </strong>
                )}
              {env && (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {orders.length > 0 && (
                    <button
                      name="action"
                      value="check"
                      className="rounded-full border px-4 py-2"
                    >
                      Consultar Asaas
                    </button>
                  )}
                  {ended &&
                    orders.some((o) => o.recurring && o.state === "ready") && (
                      <>
                        <label>
                          <input type="checkbox" name="confirmStop" /> Confirmo
                          o encerramento no Asaas · {label}
                        </label>
                        <button
                          name="action"
                          value="stop"
                          className="rounded-full border px-4 py-2 text-red-600"
                        >
                          Encerrar assinatura
                        </button>
                      </>
                    )}
                  {!ended &&
                    orders.every((o) =>
                      ["ready", "rejected"].includes(o.state),
                    ) &&
                    (orders.length < (plan.setup ? 2 : 1) ||
                      orders.some((o) => o.state === "rejected")) && (
                      <>
                        <label>
                          <input type="checkbox" name="confirm" /> Autorizo a
                          cobrança · {label}
                        </label>
                        <button
                          name="action"
                          value="create"
                          className="rounded-full bg-emerald-800 px-4 py-2 text-white"
                        >
                          Gerar cobrança
                        </button>
                      </>
                    )}
                </div>
              )}
            </form>
          );
        })}
      </div>
    </details>
  );
}
