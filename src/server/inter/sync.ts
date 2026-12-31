import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { getInterCharge, findInterCharge, type InterCharge } from "./client";
import { connection, credentials } from "./connections";
import { getPayer, type ChargeRow } from "./read";
import { interEnabled, interLocal } from "./flag";
import { documentHash, webhookDigest } from "./identity";
import type { InterChargeState, InterChargeView } from "@/lib/inter";

type Decision = {
  state: InterChargeState;
  issue?: string;
  method?: InterChargeView["method"];
  codes?: { line: string; pix: string | null };
};
export function reconcile(
  row: Pick<
    ChargeRow,
    | "organization_id"
    | "provider_id"
    | "reference"
    | "amount_cents"
    | "due_date"
    | "document_hash"
  >,
  remote: InterCharge,
): Decision {
  const review = (issue: string): Decision => ({ state: "review", issue });
  if (row.provider_id && row.provider_id !== remote.id)
    return review("Identificador divergente. Confira a cobrança no Inter.");
  if (remote.status === "EM_PROCESSAMENTO") return { state: "issuing" };
  if (remote.status === "FALHA_EMISSAO")
    return {
      state: "failed",
      issue: "O banco recusou a emissão. Confira os dados do pagador.",
    };
  if (
    remote.reference !== row.reference ||
    remote.amountCents !== row.amount_cents ||
    remote.dueDate !== row.due_date ||
    !remote.cpfCnpj ||
    documentHash(row.organization_id, remote.cpfCnpj) !== row.document_hash
  )
    return review(
      "Os dados do banco divergem da solicitação. Confira valor, vencimento e pagador.",
    );
  if (remote.status === "RECEBIDO") {
    if (remote.receivedCents !== row.amount_cents)
      return review(
        "O valor recebido não confere com o valor da cobrança. Verifique o extrato.",
      );
    return {
      state: "paid",
      method:
        remote.paymentMethod === "PIX"
          ? "pix"
          : remote.paymentMethod === "BOLETO"
            ? "boleto"
            : null,
    };
  }
  if (remote.status === "CANCELADO") return { state: "cancelled" };
  if (remote.status === "EXPIRADO") return { state: "expired" };
  if (remote.status === "A_RECEBER" || remote.status === "ATRASADO") {
    if (!remote.digitableLine) return { state: "issuing" };
    return {
      state: "open",
      codes: { line: remote.digitableLine, pix: remote.pix },
    };
  }
  return review(
    "Situação pendente de conferência no Inter. Não foi registrada baixa automática.",
  );
}

export async function syncCharge(org: string, id: string, force = false) {
  if (interLocal() || !(await interEnabled(org))) return;
  const sql = getSql();
  // Reserva por tentativa. Um processo interrompido não bloqueia a próxima consulta.
  const [row] = await sql<
    ChargeRow[]
  >`update inter_charge set attempts=attempts+1,last_check=now(),next_check=now()+interval '2 minutes'
 where organization_id=${org} and id=${id} and not simulated and state in ('issuing','open','review')
 and (last_check is null or last_check<now()-interval '10 seconds')
 and (next_check<=now() or (${force} and (provider_id is not null or created_at<now()-interval '60 seconds')))
 returning *,due_date::text as due_date`;
  if (!row) return;
  try {
    const conn = await connection(org, row.environment);
    if (!conn) throw Error("Conexão indisponível");
    const access = credentials(conn);
    const remote = row.provider_id
      ? await getInterCharge(access, row.provider_id)
      : await findInterCharge(access, {
          reference: row.reference,
          amountCents: row.amount_cents,
          dueDate: row.due_date,
          payer: { cpfCnpj: getPayer(row).document },
        });
    if (!remote) throw Error("Aguardando conciliação");
    const d = reconcile(row, remote);
    const next =
      d.state === "issuing"
        ? 60
        : d.state === "open"
          ? 900
          : d.state === "review"
            ? 3600
            : null;
    await sql`update inter_charge set provider_id=${remote.id},state=${d.state},method=${d.method ?? null},issue=${d.issue ?? null},
  payment_codes=${d.codes ? JSON.stringify(encryptSecret(JSON.stringify(d.codes))) : null}::jsonb,has_pix=${!!d.codes?.pix},
  paid_at=case when ${d.state}='paid' then now() end,
  paid_on=case when ${d.state}='paid' then ${remote.statusDate}::date end,verified_at=now(),updated_at=now(),
  next_check=${next ? sql`now()+${next}*interval '1 second'` : null}
  where organization_id=${org} and id=${id} and attempts=${row.attempts} and state in ('issuing','review','open')`;
  } catch {
    await sql`update inter_charge set issue=${row.provider_id ? "Não foi possível atualizar agora. Nova consulta agendada." : "Aguardando confirmação do banco. Não emita novamente."},
   state=case when provider_id is null then 'review' else state end,
   next_check=now()+${row.attempts >= 6 ? 30 : 2}*interval '1 minute'
   where organization_id=${org} and id=${id} and attempts=${row.attempts} and state in ('issuing','review','open')`;
  }
}
export async function syncInter(org: string) {
  if (interLocal()) return;
  const queue =
    await getSql()`select id from inter_charge where organization_id=${org} and next_check<=now() and not simulated
 order by next_check limit 5`;
  for (const r of queue) await syncCharge(org, r.id);
}

// O callback é somente um aviso. Valor, estado, pagador e meio de pagamento
// sempre vêm de uma nova consulta autenticada, nunca do conteúdo recebido.
export async function enqueueWebhook(key: string, ids: string[]) {
  if (interLocal() || !/^[0-9a-f]{64}$/.test(key) || !ids.length) return;
  const sql = getSql();
  const [account] =
    await sql`select c.organization_id,c.environment from inter_connection c join settings_module m on m.organization_id=c.organization_id and m.module='inter' where c.webhook_digest=${webhookDigest(key)}`;
  if (!account) return;
  await sql`update inter_charge set next_check=now() where organization_id=${account.organization_id} and environment=${account.environment}
 and not simulated and provider_id in ${sql(ids)} and state in ('open','issuing','review')
 and next_check>now() and (last_check is null or last_check<now()-interval '10 seconds')`;
}
