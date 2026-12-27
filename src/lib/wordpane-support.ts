import { z } from "zod";
import { canUseModule, moduleKeys, modules, needsConversationFilter, pageModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { APP_VERSION } from "@/lib/version";

export type SupportDestination =
  | { kind: "area"; create: string; history: string; waiting: string }
  | { kind: "channel"; url: string }
  | { kind: "manager" };

// A Central conhece os destinos permitidos. Nunca propagar a URL da página,
// a pergunta digitada ou o identificador de qualquer registro para o suporte.
export function supportHref(path: string, items: readonly { href: string }[]) {
  const item = items.find(({ href }) => path === href || path.startsWith(href + "/"));
  const key = item?.href === "/meu-dia" ? "hoje" : item && pageModule(item.href);
  return key && (key === "hoje" || moduleKeys.includes(key))
    ? "/suporte?area=" + key
    : "/suporte";
}

export function supportContext(session: SessionContext, area: unknown) {
  const key = moduleKeys.find((id) => id === area);
  const allowed = key && canUseModule(session, key) &&
    !(key === "settings" && needsConversationFilter(session));
  const screen = area === "hoje" ? "Meu dia" : key && allowed ? modules[key] : "";
  return [screen, "CRM v" + APP_VERSION].filter(Boolean).join(" · ");
}

export const supportTypes = [
  "Dúvida de uso", "Erro no CRM", "Acesso e permissões", "Cobrança e plano", "Sugestão",
] as const;
export const impacts = [
  "Consigo continuar", "Parte do trabalho está bloqueada", "A operação está parada",
] as const;

// O formulário da Área de clientes aceita 140 caracteres no assunto e
// 6.000 na descrição. Reservar espaço para os campos de triagem e contexto.
export const supportRequest = z.object({
  type: z.enum(supportTypes),
  impact: z.enum(impacts),
  subject: z.string().trim().min(2).max(140),
  message: z.string().trim().min(2).max(5000),
  context: z.boolean(),
});
export type SupportRequest = z.infer<typeof supportRequest>;
export type SupportDraft = { subject: string; description: string };

export function supportDraft(input: SupportRequest, context: string): SupportDraft | { error: string } {
  const parsed = supportRequest.safeParse(input);
  if (!parsed.success) return { error: "Confira o assunto e a descrição. Preencha ambos com pelo menos dois caracteres." };
  const { type, impact, subject, message } = parsed.data;
  // Proteção complementar. A pessoa ainda deve conferir a prévia antes de copiar.
  if (/(?:https?:\/\/|[^\s@]+@[^\s@]+\.[^\s@]+|\b(?:senha|password|token|api[_ -]?key|authorization)\s*[:=]\s*\S|\bbearer\s+\S+|(?:\d[. /()-]*){11})/i.test(subject + "\n" + message)) {
    return { error: "Remova links, e-mails, números pessoais e credenciais do texto antes de continuar." };
  }
  const details = [type, impact, parsed.data.context && context].filter(Boolean);
  return { subject, description: details.join("\n") + "\n\n" + message };
}
