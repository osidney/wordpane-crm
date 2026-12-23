"use server";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import {
  type Command,
  type Dashboard,
  command,
  levels,
  taskOnly,
  needsTaskConsent,
} from "@/lib/management";
import { dashboard, guard, RuleError, log } from "./store";
import { scan, decide } from "./engine";
import { diagnose } from "./diagnose";
import { published } from "@/server/ai/team-store";
import { checkRateLimit } from "@/lib/rate-limit";
import { briefing } from "./brief";
export async function manage(
  input: Command,
): Promise<{ data?: Dashboard; error?: string }> {
  try {
    const s = await getSessionOrNull();
    if (!s || s.role !== "owner" || !canUseModule(s, "agent", true))
      return { error: "Apenas o proprietário pode gerenciar a operação." };
    const db = getSql(),
      org = s.organizationId;
    const [who] =
      await db`select id from member where organization_id=${org} and user_id=${s.userId} and role='owner' and not team_invitation_pending`;
    if (!who) return { error: "Acesso indisponível." };
    const c = { org, member: String(who.id) },
      parsed = command.safeParse(input);
    if (!parsed.success) return { error: "Revise os dados da configuração." };
    const op = parsed.data;
    if (op.kind === "pause" || op.kind === "save") {
      await db.begin(async (tx) => {
        await guard(tx, c);
        if (op.kind === "pause") {
          await tx`update management_space set paused=${op.paused} where organization_id=${org}`;
          await log(
            tx,
            c,
            "director",
            op.paused ? "Gestão pausada" : "Gestão retomada",
          );
        } else {
          const p = op.policy;
          if (
            taskOnly(p.manager) &&
            p.allowed.some((action) => action !== "task")
          )
            throw new RuleError("Esta área só permite criar tarefas internas.");
          if (needsTaskConsent(p) && p.allowed.includes("task"))
            throw new RuleError(
              "Atualize a página e confirme a permissão de criar tarefas de revisão.",
            );
          const [existing] =
            await tx`select settings from management_policy where organization_id=${org} and manager=${p.manager}`;
          if ((existing?.settings.revision ?? 0) !== p.revision)
            throw new RuleError(
              "A configuração mudou em outra aba. Atualize a página.",
            );
          if (
            p.agent &&
            !(await published(org)).config.agents.some(
              (a) => a.enabled && a.id === p.agent,
            )
          )
            throw new RuleError("Escolha um agente ativo da equipe publicada.");
          if (p.dailyBrief && (!p.agent || !p.budget || p.level < 1))
            throw new RuleError(
              "A orientação automática exige agente, nível Consultor ou superior e orçamento positivo.",
            );
          const next = {
            ...p,
            internalReviews: p.allowed.includes("task"),
            revision: p.revision + 1,
          };
          await tx`insert into management_policy(organization_id,manager,member_id,settings,next_run) values(${org},${p.manager},${who.id},${JSON.stringify(next)}::text::jsonb,case when ${p.enabled} then now() else null end)
 on conflict(organization_id,manager) do update set member_id=excluded.member_id,settings=excluded.settings,next_run=excluded.next_run`;
          await log(
            tx,
            c,
            p.manager,
            "Configuração v" +
              next.revision +
              " · " +
              (p.enabled ? levels[p.level] : "Inativo") +
              " · " +
              p.limit +
              "/dia · " +
              (p.allowed.join(", ") || "Sem ações"),
          );
        }
      });
    } else if (op.kind === "scan" || op.kind === "simulate") {
      if (
        !checkRateLimit("management-scan:" + org, { windowMs: 60000, max: 10 })
          .allowed
      )
        throw new RuleError("Aguarde um minuto antes de analisar novamente.");
      if (op.kind === "simulate")
        return {
          data: {
            ...(await dashboard(c)),
            simulation: await diagnose(org, c.member),
          },
        };
      await scan(c);
    } else if (op.kind === "brief") await briefing(c, op.manager ?? "director");
    else if ("id" in op) await decide(c, op.id, op.kind);
    return { data: await dashboard(c) };
  } catch (e) {
    if (e instanceof RuleError) return { error: e.message };
    console.warn(
      "[gestão] operação indisponível",
      e instanceof Error ? e.name : "erro",
    );
    return {
      error:
        "Não foi possível concluir. Verifique o histórico antes de repetir.",
    };
  }
}
