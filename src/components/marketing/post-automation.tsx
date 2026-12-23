"use client";
import { Workflow } from "lucide-react";
import { useRef } from "react";
import type { Destination, Publication } from "@/server/marketing/social-api";
import type { SocialResult, Entry } from "@/server/marketing/social-actions";
import {
  instagramRuleSchema,
  type InstagramRuleSettings,
} from "@/lib/instagram-automations";
import { InstagramRuleEditor } from "@/components/instagram-automations/rule-editor";
import { InstagramAiSuggestion } from "@/components/instagram-automations/ai-suggestion";

export function PostAutomation({
  draft,
  onChange,
  selected,
  context,
  busy,
}: {
  draft: Publication;
  onChange: (value: Publication) => void;
  selected: Destination[];
  context: SocialResult["instagram"];
  busy: boolean;
}) {
  const previous = useRef<InstagramRuleSettings | null>(null);
  const config = draft.instagramAutomation;
  if (!config && !selected.some((a) => a.platform === "instagram")) return null;
  const account = selected.find(
    (a) => a.platform === "instagram" && a.id === context?.accountId,
  );
  const first = context?.stages[0];
  const latest = context?.existing.find((r) => r.id === config?.ruleId);
  const changed =
    !!latest &&
    JSON.stringify(instagramRuleSchema.safeParse(latest.rule)) !==
      JSON.stringify(instagramRuleSchema.safeParse(config?.rule));
  const available = Boolean(
    account && first && (!config || config.accountId === account.id),
  );
  const caption =
    (account && draft.captions?.[account.id]?.trim()) || draft.caption;
  const change = (value: InstagramRuleSettings) => {
    if (account)
      onChange({
        ...draft,
        instagramAutomation: {
          accountId: account.id,
          rule: { ...value, postId: null },
        },
      });
  };
  return (
    <section className="grid min-w-0 gap-3 border-t pt-5">
      <label className="flex flex-wrap items-center gap-2 font-semibold">
        <Workflow size={17} /> Automação de comentários
        <input
          aria-label="Automatizar comentários no Instagram"
          type="checkbox"
          className="ml-auto !size-4 !min-h-4 !p-0 shrink-0 accent-primary"
          checked={!!config}
          disabled={busy || (!available && !config)}
          onChange={(e) => {
            if (!e.target.checked)
              onChange({ ...draft, instagramAutomation: undefined });
            else if (first) {
              previous.current = null;
              change({
                name: caption.trim().slice(0, 80) || "Comentários do Instagram",
                postId: null,
                keywords: [],
                match: "phrase",
                repeat: "once",
                privateText: "",
                publicText: null,
                entryStageId: first.id,
                funnelId: first.funnel_id,
                fromStageId: null,
                continuation: null,
              });
            }
          }}
        />
        {config ? "Ativa" : "Ativar"}
      </label>
      <small>
        {available
          ? "Após a confirmação do Instagram, a regra será vinculada a esta publicação em " +
            account?.name +
            "."
          : "Habilite Automações do Instagram, selecione a conta conectada ao CRM via Zernio e confira as etapas abertas do funil."}
      </small>
      {available && config && context && (
        <>
          <label className="grid min-w-0 gap-1 text-sm font-medium">
            Automação da publicação
            <select
              className="w-full min-w-0 rounded-xl border border-input bg-background p-2"
              disabled={busy}
              value={config.ruleId ?? ""}
              onChange={(e) => {
                const current = context.existing.find(
                  (r) => r.id === e.target.value,
                );
                if (!current) {
                  change(previous.current ?? config.rule);
                  return;
                }
                if (!config.ruleId) previous.current = config.rule;
                onChange({
                  ...draft,
                  instagramAutomation: {
                    accountId: config.accountId,
                    ruleId: current.id,
                    rule: current.rule,
                  },
                });
              }}
            >
              <option value="">Criar nova automação</option>
              {config.ruleId &&
                !context.existing.some((r) => r.id === config.ruleId) && (
                  <option value={config.ruleId} disabled>
                    Automação indisponível
                  </option>
                )}
              <optgroup label="Vincular automação existente">
                {context.existing.map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.rule.name} · {r.rule.keywords.join(", ").slice(0, 46)}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          {config.ruleId ? (
            <div className="grid min-w-0 gap-2 rounded-xl bg-muted p-3 text-sm [overflow-wrap:anywhere]">
              {latest && changed && (
                <button
                  type="button"
                  className="min-h-10 rounded-xl border bg-background p-2 font-medium text-primary"
                  disabled={busy}
                  onClick={() =>
                    onChange({
                      ...draft,
                      instagramAutomation: { ...config, rule: latest.rule },
                    })
                  }
                >
                  Carregar alterações da regra para revisar
                </button>
              )}
              <strong>{config.rule.name}</strong>
              <p>{config.rule.keywords.join(", ")}</p>
              <p>Direct · {config.rule.privateText}</p>
              {config.rule.publicText && (
                <p>Resposta pública · {config.rule.publicText}</p>
              )}
              <small>
                Após o vínculo, alterações na regra valem para todas as
                publicações selecionadas. Se a regra mudar antes da publicação,
                revise o vínculo.
              </small>
            </div>
          ) : (
            <>
              {!context.existing.length && (
                <small>
                  Para reutilizar uma regra, ative uma automação de publicações
                  específicas nesta conta.
                </small>
              )}
              <InstagramAiSuggestion
                caption={caption}
                stages={context.stages}
                onApply={change}
                disabled={busy}
              />
              <InstagramRuleEditor
                value={config.rule}
                stages={context.stages}
                onChange={change}
                disabled={busy}
              />
              {!instagramRuleSchema.safeParse(config.rule).success && (
                <small role="status">
                  Confira o nome da regra, as palavras-chave, as mensagens e as
                  etapas antes de salvar.
                </small>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

export function AutomationSummary({
  entry: e,
  demo,
}: {
  entry: Entry;
  demo?: boolean;
}) {
  const config = e.document.instagramAutomation;
  if (!config) return null;
  const status = ["cancelled", "canceled"].includes(e.state)
    ? "Agendamento cancelado"
    : demo
      ? "Simulação · sem respostas reais"
      : e.instagram_status === "check_edit"
        ? "Alteração sem confirmação. Automação suspensa. Confira a publicação antes de criar a regra manualmente."
        : e.instagram_status === "bound"
          ? "Vinculada · gerencie em Redes sociais → Automações"
          : e.instagram_status === "replay"
            ? "Vinculada · verificando comentários"
            : e.instagram_status === "blocked"
              ? "Confira se a regra continua ativa e sem alterações, a conta e o funil. Se a regra mudou, vincule a publicação manualmente em Redes sociais → Automações."
              : e.instagram_status === "unconfirmed" ||
                  ["failed", "partial", "unknown", "published"].includes(
                    e.state,
                  )
                ? "Sem confirmação do post no Instagram. Use Consultar entrega para verificar novamente sem republicar."
                : "Ativação após confirmação do Instagram";
  return (
    <div className="grid min-w-0 gap-1 rounded-lg border p-3 text-sm [overflow-wrap:anywhere]">
      <strong>
        {config.ruleId ? "Automação compartilhada" : "Automação"} ·{" "}
        {config.rule.name}
      </strong>
      <span>{config.rule.keywords.join(", ")}</span>
      <small>{status}</small>
      {e.state === "draft" && (
        <details>
          <summary>Revisar respostas</summary>
          <p>Direct · {config.rule.privateText}</p>
          {config.rule.publicText && (
            <p>Resposta pública · {config.rule.publicText}</p>
          )}
          {config.rule.buttons?.map((b) => (
            <p key={b.label}>
              {b.label} {b.type === "url" && b.url}
            </p>
          ))}
        </details>
      )}
    </div>
  );
}
