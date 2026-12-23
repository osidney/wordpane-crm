import type { TransactionSql } from "postgres";
import { checkAutonomy, reserveAutonomy } from "@/server/autonomy/gate";
import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { specialistFor } from "./specialist";
import { OutreachError } from "./recipient";
import type { SearchSpec } from "./apify-actors";

// One charge per launched source, one send per company. A preflight never consumes quota.
export function researchAction(
  org: string,
  spec: SearchSpec,
  reference: string,
  tx?: TransactionSql,
) {
  return {
    org,
    area: "prospecting" as const,
    action: "research" as const,
    agent: spec.specialist?.id || "",
    channel: "research",
    reference,
    tx,
  };
}

export async function validateResearch(
  org: string,
  owner: string | null,
  spec: SearchSpec,
  reference: string,
  tx?: TransactionSql,
  record = false,
) {
  const sql = tx ?? getSql();
  if (spec.mode === "auto" && spec.specialist && !spec.authorizeMission)
    throw new OutreachError(
      "Confirme a missão automática ou mantenha a revisão humana.",
    );
  if (spec.specialist) {
    const [member] =
      await sql`select role from member where organization_id=${org} and id=${owner}`;
    if (!canConfigure(member?.role))
      throw new OutreachError(
        "Um administrador precisa configurar a missão novamente.",
      );
    if (spec.mode !== "auto")
      await specialistFor(org, spec.specialist.id, spec.specialist.revision);
  }
  if (spec.mode === "auto" && spec.specialist) {
    const [policy] =
      await sql`select enabled from prospect_policy where organization_id=${org}`;
    if (!policy?.enabled)
      throw new OutreachError(
        "Ative o envio automático nas configurações de Prospecção ou escolha revisão humana.",
      );
    await verifySend(
      org,
      reference,
      spec.specialist.id,
      spec.specialist.revision,
      false,
      tx,
      record,
    );
  }
  const check = await checkAutonomy({
    ...researchAction(org, spec, reference, tx),
    record,
  });
  if (!check.allowed) throw new OutreachError(check.reason);
}

export async function verifySend(
  org: string,
  reference: string,
  id: string | null,
  revision: number | null,
  reserve = false,
  tx?: TransactionSql,
  record = false,
) {
  if (id !== null) await specialistFor(org, id, revision ?? 0);
  const args = {
    org,
    area: "prospecting" as const,
    action: "send" as const,
    agent: id || "",
    channel: "whatsapp",
    reference,
    tx,
  };
  if (reserve) {
    const result = await reserveAutonomy(args);
    if (!result.allowed) throw new OutreachError(result.reason);
    return result.ticket;
  }
  const check = await checkAutonomy({ ...args, record });
  if (!check.allowed) throw new OutreachError(check.reason);
  return null;
}

export function needsReview(
  evidence: string[],
  fit: string | null,
  specialist: boolean,
) {
  if (!evidence.length)
    return "Revise a abordagem. A análise não indicou uma evidência da empresa.";
  if (specialist && fit !== "high")
    return "A missão exige alta aderência à oferta. Confira a análise antes de abordar.";
  return "";
}

// A stopped recurring search must not send its backlog, including child executions.
export async function verifyMissionActive(
  org: string,
  searchId: string | null,
  tx?: TransactionSql,
) {
  if (!searchId) return;
  const sql = tx ?? getSql();
  const [active] = await sql`select 1 from prospect_search s
    join prospect_search root on root.organization_id=s.organization_id and root.id=coalesce(s.parent_id,s.id)
    where s.id=${searchId} and s.organization_id=${org}
      and (root.cadence='once' or root.enabled)`;
  if (!active)
    throw new OutreachError(
      "A busca recorrente foi interrompida. Revise a abordagem.",
    );
}
