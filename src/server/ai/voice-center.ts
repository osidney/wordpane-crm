"use server";
import { callCenterEnabled } from "@/lib/call-availability";
import { z } from "zod";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { savedKeys, savedToken } from "@/server/zernio/saved-keys";
import { checkRateLimit } from "@/lib/rate-limit";
import { voiceKey } from "./voice-provider";
import { demo, selection, ownedNumbers, enableForward } from "./voice-zernio";
import { decryptSecret } from "@/lib/crypto";
import type { AgentCall } from "@/lib/agent-calls";
import { canReadConversation } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
type Result = {
  error?: string;
  message?: string;
  local?: boolean;
  writable?: boolean;
  keys?: { id: string; label: string }[];
  lines?: Awaited<ReturnType<typeof ownedNumbers>>;
  history?: AgentCall[];
  more?: boolean;
};
const query = z.discriminatedUnion("op", [
  z.object({ op: z.literal("start") }),
  z.object({ op: z.literal("lines"), key: selection.shape.key }),
  z.object({ op: z.literal("enable"), target: selection }),
  z.object({ op: z.literal("history"), page: z.int().min(0).max(10000) }),
]);
export async function voiceCenterAction(
  input: z.infer<typeof query>,
): Promise<Result> {
  const s = await getSessionOrNull(),
    parsed = query.safeParse(input);
  if (!s || s.role !== "owner" || !parsed.success)
    return { error: "Acesso restrito ao proprietário." };
  if (!callCenterEnabled) return {error: "Central de ligações desativada."};
  const org = s.organizationId,
    q = parsed.data;
  if (
    !checkRateLimit("voice-center:" + org, { max: 40, windowMs: 60000 }).allowed
  )
    return { error: "Aguarde um minuto para consultar novamente." };
  try {
    if (q.op === "history") {
      if (!canUseModule(s, "inbox"))
        return { error: "Sem acesso à caixa de entrada." };
      const rows =
        await getSql()`select content,conversation_id from crm_agent_call where organization_id=${org} order by started_at desc,remote_id limit 11 offset ${q.page * 10}`;
      const history: AgentCall[] = [];
      for (const r of rows.slice(0, 10)) {
        if (
          r.conversation_id &&
          !(await canReadConversation(s, r.conversation_id))
        )
          continue;
        history.push(JSON.parse(decryptSecret(r.content)) as AgentCall);
      }
      return { history, more: rows.length > 10 };
    }
    if (demo())
      return q.op === "start"
        ? { local: true, keys: [] }
        : { error: "Conexões reais bloqueadas no simulador." };
    if (q.op === "start")
      return {
        writable: process.env.CRM_ZERNIO_VOICE === "1",
        keys: (await savedKeys(org)).map(({ id, label }) => ({ id, label })),
      };
    const token = await savedToken(
      org,
      q.op === "lines" ? q.key : q.target.key,
    );
    if (!token)
      return { error: "Chave indisponível. Revise a integração Zernio." };
    if (q.op === "lines") return { lines: await ownedNumbers(token) };
    const [record] =
      await getSql()`select agent_id from crm_call_connector where enabled and secret is not null and organization_id=${org} and id=${q.target.connector}`;
    if (!record)
      return {
        error: "Confirme a conexão do agente e o webhook de transcrição.",
      };
    const status = await enableForward(
      token,
      await voiceKey(org),
      record.agent_id,
      q.target,
    );
    if (status === "ok")
      return {
        message:
          "Encaminhamento confirmado pela Zernio. Valide o atendimento com uma ligação autorizada.",
      };
    return {
      error: {
        blocked: "Ativação não autorizada neste ambiente.",
        stale: "A linha já está em uso ou foi alterada. Consulte novamente.",
        check:
          "Confira o número SIP importado no ElevenLabs, o agente atribuído e a permissão de leitura.",
        unknown:
          "Sem confirmação. Consulte a linha na Zernio antes de tentar novamente.",
      }[status],
    };
  } catch {
    return {
      error:
        q.op === "enable"
          ? "Não foi possível confirmar a ativação. Confira a linha na Zernio e as credenciais do ElevenLabs antes de repetir."
          : "Falha na consulta. Revise as permissões e tente novamente.",
    };
  }
}
