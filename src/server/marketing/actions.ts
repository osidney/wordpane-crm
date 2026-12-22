"use server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { createInput } from "@/server/tasks/model";
import { tasksEnabled } from "@/server/tasks/access";
import { createTask } from "@/server/tasks/service";
import { isProvider, type MarketingLead, type Provider } from "@/lib/marketing";
import { marketingOwner, filters } from "./access";
import {
  availableKeys,
  listZernio,
  connectZernio,
  connectAccount,
  disconnectAccount,
  syncAccount,
  listAvailable,
  connectorMessage,
} from "./connectors";
import { analyzeMarketing, getMarketingOrigin } from "./analytics";
const unavailable = {
  error: "Acesso indisponível. Confira o módulo e as permissões.",
};
const wait = { error: "Aguarde um minuto antes de repetir a operação." };
export async function accountAction(
  kind: "list" | "connect" | "sync" | "disconnect",
  provider: string,
  id?: string,
): Promise<{ error?: string; accounts?: { id: string; name: string }[] }> {
  const s = await marketingOwner();
  if (!s || !isProvider(provider)) return unavailable;
  const org = s.organizationId;
  if (
    !checkRateLimit("marketing:connect:" + org, { max: 30, windowMs: 60000 })
      .allowed
  )
    return wait;
  try {
    if (kind === "list")
      return {
        accounts: (await listAvailable(org, provider, s.userId)).map((a) => ({
          id: a.id,
          name: a.name,
        })),
      };
    if (!id || typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,110}$/.test(id))
      return { error: "Selecione a conta novamente." };
    if (kind === "connect") await connectAccount(org, provider, id, s.userId);
    else if (kind === "sync") await syncAccount(org, provider, id);
    else if (kind === "disconnect") await disconnectAccount(org, provider, id);
    else return unavailable;
    return {};
  } catch (e) {
    return { error: connectorMessage(e) };
  }
}
export async function askMarketing(
  days: number,
  currency: string,
  question: string,
  provider?: Provider,
  account?: string,
): Promise<{ error?: string; summary?: string; leads?: MarketingLead[] }> {
  const s = await marketingOwner();
  if (
    !s ||
    !filters.safeParse({ days, currency, provider, account }).success ||
    typeof question !== "string" ||
    question.length > 800
  )
    return unavailable;
  if (
    !checkRateLimit("marketing:ai:" + s.organizationId, {
      max: 5,
      windowMs: 60000,
    }).allowed
  )
    return wait;
  try {
    return await analyzeMarketing(
      s.organizationId,
      days,
      currency,
      question,
      provider,
      account,
    );
  } catch {
    return {
      error:
        "Não foi possível concluir a análise. Confira provedor, modelo e orçamento da IA.",
    };
  }
}
export async function createMarketingTask(
  title: string,
  detail: string,
): Promise<{ ok?: boolean; error?: string }> {
  const s = await marketingOwner();
  if (!s) return unavailable;
  if (!(await tasksEnabled(s.organizationId)))
    return {
      error: "Ative Tarefas em Configurações para preparar o acompanhamento.",
    };
  const input = createInput.safeParse({ title, description: detail });
  if (!input.success)
    return { error: "Confira o título e a descrição da tarefa." };
  if (
    !checkRateLimit("marketing:task:" + s.organizationId, {
      max: 10,
      windowMs: 60000,
    }).allowed
  )
    return wait;
  try {
    await createTask(s, input.data);
    return { ok: true };
  } catch {
    return { error: "Confira a lista de tarefas antes de tentar novamente." };
  }
}
export async function contactMarketing(id: string) {
  const s = await marketingOwner();
  if (!s || typeof id !== "string" || !id || id.length > 150) return null;
  return getMarketingOrigin(s.organizationId, id);
}

const zKey = z.union([
  z.object({ saved: z.string().regex(/^[a-f0-9]{64}$/) }),
  z.object({ manual: z.string().trim().min(8).max(4096).regex(/^\S+$/) }),
]);
const zRequest = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("keys") }),
  z.object({ kind: z.literal("discover"), key: zKey }),
  z.object({
    kind: z.literal("connect"),
    key: zKey,
    provider: z.string(),
    id: z.string().regex(/^[a-zA-Z0-9_-]{1,110}$/),
    manager: z.string().min(1).max(256),
  }),
]);
export async function marketingZernio(
  input: z.infer<typeof zRequest>,
): Promise<{
  error?: string;
  keys?: { id: string; label: string }[];
  accounts?: {
    provider: Provider;
    id: string;
    name: string;
    manager: string;
    currency: string;
  }[];
}> {
  const s = await marketingOwner();
  if (!s) return unavailable;
  const org = s.organizationId;
  if (
    !checkRateLimit("marketing:connect:" + org, { max: 30, windowMs: 60000 })
      .allowed
  )
    return wait;
  const parsed = zRequest.safeParse(input);
  if (!parsed.success)
    return { error: "Confira a chave e selecione a conta novamente." };
  const req = parsed.data;
  try {
    if (req.kind === "keys") return { keys: await availableKeys(org) };
    if (req.kind === "discover")
      return {
        accounts: (await listZernio(org, req.key)).map(
          ({ provider, id, name, manager, currency }) => ({
            provider,
            id,
            name,
            manager,
            currency,
          }),
        ),
      };
    await connectZernio(org, req.key, req.provider, req.id, req.manager);
    return {};
  } catch (e) {
    return { error: connectorMessage(e) };
  }
}
