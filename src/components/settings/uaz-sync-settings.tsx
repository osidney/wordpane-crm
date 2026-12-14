"use client";
import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncPolicy, type SyncPolicy } from "@/lib/uaz-sync";

type Options = {
  policy: SyncPolicy;
  stages: { id: string; name: string; funnel: string }[];
  members: { id: string; name: string }[];
  grants: { id: string; name: string; phone: string | null }[];
};
const field = "min-w-0 rounded-lg border border-border bg-background px-3 py-2";
export const modes = {
  full: "Completa",
  selective: "Seletiva por comando",
  registered: "Somente contatos cadastrados",
};
export function SyncMode({
  value,
  onChange,
}: {
  value: SyncPolicy["mode"];
  onChange: (mode: SyncPolicy["mode"]) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      Sincronização
      <select
        className={field}
        value={value}
        onChange={(e) => onChange(e.target.value as SyncPolicy["mode"])}
      >
        {Object.entries(modes).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function UazSyncSettings({
  account,
  groups,
  onSaved,
}: {
  account: string;
  groups: boolean;
  onSaved: () => Promise<void>;
}) {
  const [options, setOptions] = useState<Options>();
  const [draft, setDraft] = useState<SyncPolicy>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function request(action: string, body: object = {}) {
    const response = await fetch("/api/settings/uazapi", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, key: account, ...body }),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(
        data.error?.message ?? "Não foi possível atualizar a sincronização.",
      );
    return data;
  }
  async function update(action: "sync" | "revoke" | "refresh", id?: string) {
    if (busy) return;
    if (action === "sync" && !syncPolicy.safeParse(draft).success) {
      setNotice("Use comandos diferentes com 2 a 48 caracteres.");
      return;
    }
    if (
      action === "sync" &&
      options?.policy.mode !== draft?.mode &&
      !window.confirm(
        "Alterar o modo de sincronização? As liberações anteriores serão removidas. O histórico existente será mantido.",
      )
    )
      return;
    if (
      action === "revoke" &&
      !window.confirm(
        "Pausar novas mensagens deste contato? O histórico já salvo será mantido.",
      )
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      if (action === "sync") await request("sync", { policy: draft });
      if (action === "revoke") await request("revoke", { id });
      const next: Options = await request("syncOptions");
      setOptions(next);
      if (action === "sync" || !draft) setDraft(next.policy);
      if (action === "sync") {
        await onSaved();
        setNotice("Sincronização salva.");
      }
      if (action === "revoke")
        setNotice("Sincronização pausada para este contato.");
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "Falha ao consultar a conexão.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="my-3 rounded-xl border border-border text-sm"
      onToggle={(e) => {
        if (e.currentTarget.open && !options) void update("refresh");
      }}
    >
      <summary className="cursor-pointer p-3 font-semibold">
        <ShieldCheck className="mr-2 inline text-brand-text" size={17} />
        Sincronização de conversas
      </summary>
      {notice && (
        <p role="status" className="px-3 pb-2">
          {notice}
        </p>
      )}
      {!options && (
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          className="m-3"
          onClick={() => void update("refresh")}
        >
          {busy ? "Consultando…" : "Tentar novamente"}
        </Button>
      )}
      {draft && options && (
        <fieldset disabled={busy} className="grid min-w-0 gap-3 border-t p-3">
          <SyncMode
            value={draft.mode}
            onChange={(mode) => setDraft({ ...draft, mode })}
          />
          <p className="text-xs text-muted-foreground">
            {draft.mode === "full"
              ? "Recebe todas as conversas individuais. Os grupos seguem a configuração da conta."
              : draft.mode === "registered"
                ? "Recebe novas mensagens apenas de contatos ativos já cadastrados nesta conexão. Grupos ficam de fora."
                : "Envie o comando sozinho pelo WhatsApp da conta. O destinatário verá o comando. O CRM registra apenas as mensagens seguintes. Grupos ficam de fora."}{" "}
            O histórico já salvo permanece no CRM.
          </p>
          {groups && draft.mode !== "full" && (
            <p role="alert">Desative as conversas em grupo antes de salvar.</p>
          )}
          {draft.mode === "selective" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["start", "stop"] as const).map((k) => (
                  <label className="grid gap-1" key={k}>
                    {k === "start" ? "Liberar conversa" : "Pausar conversa"}
                    <input
                      className={field}
                      maxLength={48}
                      value={draft[k]}
                      onChange={(e) =>
                        setDraft({ ...draft, [k]: e.target.value })
                      }
                    />
                  </label>
                ))}
                <label className="grid min-w-0 gap-1">
                  Funil e etapa inicial
                  <select
                    className={field}
                    value={draft.stageId ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, stageId: e.target.value || null })
                    }
                  >
                    <option value="">Primeira etapa do funil padrão</option>
                    {options.stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.funnel} · {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid min-w-0 gap-1">
                  Responsável pelo atendimento
                  <select
                    className={field}
                    value={draft.assigneeId ?? ""}
                    onChange={(e) =>
                      setDraft({ ...draft, assigneeId: e.target.value || null })
                    }
                  >
                    <option value="">
                      Manter responsável ou deixar sem atribuição
                    </option>
                    {options.members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={draft.ai}
                  onChange={(e) => setDraft({ ...draft, ai: e.target.checked })}
                />
                Permitir respostas automáticas da IA
              </label>
              <p className="text-xs text-muted-foreground">
                Novas negociações geram o alerta do funil. Negociações
                existentes mantêm a etapa. A pausa individual da IA é
                respeitada.
              </p>
            </>
          )}
          <Button
            type="button"
            className="justify-self-end"
            disabled={busy || (groups && draft.mode !== "full")}
            onClick={() => void update("sync")}
          >
            Salvar sincronização
          </Button>
          {options.policy.mode === "selective" && (
            <div className="border-t pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>Conversas liberadas ({options.grants.length})</strong>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void update("refresh")}
                >
                  Atualizar
                </Button>
              </div>
              <ul className="max-h-60 divide-y overflow-auto">
                {options.grants.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <span className="break-all">
                      {g.name} {g.phone}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void update("revoke", g.id)}
                    >
                      Pausar
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </fieldset>
      )}
    </details>
  );
}
