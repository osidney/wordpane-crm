"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { update, modes } from "@/lib/autonomy";
import { lockControl } from "@/server/autonomy/gate";
const change = z.union([
  update,
  z
    .object({ revision: z.number().int().nonnegative(), paused: z.boolean() })
    .strict(),
]);
export async function saveControl(input: unknown) {
  const s = await requireSession();
  if (s.role !== "owner" || !canUseModule(s, "agent", true))
    return "Acesso indisponível.";
  const org = s.organizationId,
    parsed = change.safeParse(input);
  if (!parsed.success)
    return "Revise o objetivo, as ações e a faixa de horários.";
  const op = parsed.data;
  const result = await getSql().begin(async (tx) => {
    await lockControl(tx, org);
    const [member] =
      await tx`select id from member where organization_id=${org} and user_id=${s.userId} and role='owner' and not team_invitation_pending for share`;
    if (!member) return "Apenas o proprietário pode alterar regras.";
    await tx`insert into autonomy_control(organization_id) values(${org}) on conflict do nothing`;
    const [row] =
      await tx`select * from autonomy_control where organization_id=${org} for update`;
    if (row?.revision !== op.revision)
      return "Outra pessoa alterou as regras. Atualize a tela antes de continuar.";
    const paused = "paused" in op ? op.paused : row.paused;
    const policies =
      "value" in op ? { ...row.policies, [op.area]: op.value } : row.policies;
    await tx`update autonomy_control set paused=${paused},policies=${JSON.stringify(policies)}::text::jsonb,revision=revision+1,updated_at=now(),updated_by=${s.userId} where organization_id=${org}`;
    const reason =
      "value" in op
        ? "Política salva · " + modes[op.value.mode]
        : paused
          ? "Pausa geral"
          : "Pausa retirada";
    await tx`insert into autonomy_activity(organization_id,area,action,agent,channel,reference,status,reason,revision) values(${org},${"area" in op ? op.area : "global"},'settings',${member.id},'',${String(op.revision + 1)},'changed',${reason},${op.revision + 1})`;
    return "";
  });
  if (!result) revalidatePath("/agent/autonomia");
  return result;
}
