"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import styles from "./uazapi.module.css";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { formatPhone } from "@/lib/utils";
import { MessagesSquare, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { syncPolicy, type SyncPolicy } from "@/lib/uaz-sync";

type Options = {
  policy: SyncPolicy;
  stages: { id: string; name: string; funnel: string }[];
  members: { id: string; name: string }[];
  grantCount: number;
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
  compact = false,
}: {
  compact?: boolean;
  value: SyncPolicy["mode"];
  onChange: (mode: SyncPolicy["mode"]) => void;
}) {
  return (
    <label className="grid gap-1 text-sm">
      <span className={compact ? "sr-only" : undefined}>Sincronização</span>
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
  open,
  onSaved,
}: {
  account: string;
  groups: boolean;
  open: boolean;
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
  const [directory, setDirectory] = useState<{
    items: { id: string; name: string; phone: string | null }[];
    page: number;
    pages: number;
    found: number;
    query: string;
  }>();
  const [search, setSearch] = useState("");
  const [listNotice, setListNotice] = useState("");
  async function list(
    page: number,
    query: string,
    pause?: { id: string; name: string },
  ) {
    if (busy) return;
    if (
      pause &&
      !(await askCrm({title:"Pausar sincronização?", message:"Pausar a sincronização de " +
          pause.name +
          "? O histórico já salvo será mantido.", confirmLabel:"Pausar sincronização", tone:"warning"}))
    )
      return;
    setBusy(true);
    setListNotice("");
    if (!directory) setNotice("");
    try {
      if (pause) await request("revoke", { id: pause.id });
      const data = await request("grants", { page, query });
      setDirectory({ ...data, query });
      setOptions((old) => old && { ...old, grantCount: data.total });
      if (pause)
        setListNotice("Sincronização pausada para " + pause.name + ".");
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Não foi possível consultar as conversas.";
      if (directory) setListNotice(message);
      else setNotice(message);
    } finally {
      setBusy(false);
    }
  }
  const disableGroups = groups && !!draft && draft.mode !== "full";
  async function update(action: "sync" | "refresh") {
    if (busy) return;
    if (action === "sync" && !syncPolicy.safeParse(draft).success) {
      setNotice("Use comandos diferentes com 2 a 48 caracteres.");
      return;
    }
    if (
      action === "sync" &&
      (disableGroups || options?.policy.mode !== draft?.mode) &&
      !(await askCrm({title:"Salvar sincronização?", message:disableGroups
          ? "Salvar o novo modo e desativar as conversas em grupo nesta conta? O histórico será mantido. Para voltar a receber grupos, escolha Completa e reative os grupos."
          : "Alterar o modo de sincronização? As liberações anteriores serão removidas. O histórico existente será mantido.", confirmLabel:"Salvar sincronização", tone:"success"}))
    )
      return;
    setBusy(true);
    setNotice("");
    try {
      if (action === "sync")
        await request("sync", { policy: draft, disableGroups });
      const next: Options = await request("syncOptions");
      setOptions(next);
      if (action === "sync" || !draft) setDraft(next.policy);
      if (action === "sync") {
        await onSaved();
        setNotice(
          disableGroups
            ? "Sincronização salva. Grupos desativados nesta conta."
            : "Sincronização salva.",
        );
      }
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
      open={open}
      className={styles.panel}
      onToggle={(e) => {
        if (e.currentTarget.open && !options) void update("refresh");
      }}
    >
      <summary hidden>Sincronização de conversas</summary>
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
        <fieldset disabled={busy} className="grid min-w-0 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-base font-bold">
              <ShieldCheck className="text-brand-text" size={19} />
              Sincronização de conversas
            </h3>
            <SyncMode
              compact
              value={draft.mode}
              onChange={(mode) => setDraft({ ...draft, mode })}
            />
          </div>
          <p
            className={
              draft.mode === options.policy.mode && draft.mode === "selective"
                ? "sr-only"
                : "text-xs text-muted-foreground"
            }
          >
            {draft.mode === "full"
              ? "Recebe todas as conversas individuais. Os grupos seguem a configuração da conta."
              : draft.mode === "registered"
                ? "Recebe novas mensagens apenas de contatos ativos já cadastrados nesta conexão. Grupos ficam de fora."
                : "Envie o comando sozinho pelo WhatsApp da conta. O destinatário verá o comando. O CRM registra apenas as mensagens seguintes. Grupos ficam de fora."}{" "}
            O histórico já salvo permanece no CRM.
          </p>
          {draft.mode === "selective" && (
            <>
              <div className={styles.fields}>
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
                  Funil de vendas e etapa inicial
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
                  Responsável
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
              <div className="flex items-center gap-2">
                <Switch
                  size="sm"
                  label="Permitir respostas automáticas da IA"
                  checked={draft.ai}
                  onCheckedChange={(ai) => setDraft({ ...draft, ai })}
                />
                Permitir respostas automáticas da IA
              </div>
            </>
          )}
          {disableGroups && (
            <p role="status" className="rounded-lg bg-subtle p-3 text-sm">
              Ao confirmar, você também desativa as conversas em grupo nesta
              conta. O histórico será preservado.
            </p>
          )}
          <div className={styles.footer}>
            {options.policy.mode === "selective" && (
              <>
                <span className="mr-auto flex items-center gap-2 font-semibold">
                  <MessagesSquare size={16} className="text-brand-text" />
                  Conversas liberadas
                  <span className={styles.count}>{options.grantCount}</span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setSearch("");
                    void list(1, "");
                  }}
                >
                  Gerenciar conversas
                </Button>
              </>
            )}
            <Button
              type="button"
              disabled={busy}
              onClick={() => void update("sync")}
            >
              Salvar sincronização
            </Button>
          </div>
        </fieldset>
      )}
      {directory && (
        <CrmDialog
          title="Conversas liberadas"
          icon={MessagesSquare}
          busy={busy}
          onClose={() => setDirectory(undefined)}
          footer={
            <>
              <span className="mr-auto text-xs text-text-2" aria-live="polite">
                {directory.found}{" "}
                {directory.found === 1 ? "resultado" : "resultados"} · Página{" "}
                {directory.page} de {directory.pages}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || directory.page <= 1}
                onClick={() => void list(directory.page - 1, directory.query)}
              >
                Anterior
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || directory.page >= directory.pages}
                onClick={() => void list(directory.page + 1, directory.query)}
              >
                Próxima
              </Button>
            </>
          }
        >
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void list(1, search);
            }}
          >
            <input
              data-dialog-autofocus
              className={field + " flex-1"}
              type="search"
              maxLength={100}
              placeholder="Nome ou telefone"
              aria-label="Nome ou telefone"
              value={search}
              disabled={busy}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Buscar"
              disabled={busy}
            >
              <Search size={16} />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              aria-label="Atualizar"
              disabled={busy}
              onClick={() =>
                void list(
                  search === directory.query ? directory.page : 1,
                  search,
                )
              }
            >
              <RefreshCw size={16} />
            </Button>
          </form>
          {listNotice && (
            <p role="status" className="mt-3">
              {listNotice}
            </p>
          )}
          {!directory.items.length && (
            <p className="py-6 text-center text-text-2">
              {directory.query
                ? "Nenhum contato encontrado."
                : "Nenhuma conversa liberada."}
            </p>
          )}
          <ul
            className="mt-3 max-h-[45dvh] divide-y overflow-y-auto"
            aria-busy={busy}
          >
            {directory.items.map((g) => (
              <li
                key={g.id}
                className="flex items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0 break-words">
                  <strong>{g.name}</strong>
                  {g.phone && (
                    <div className="text-xs text-text-2">
                      {formatPhone(g.phone)}
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void list(directory.page, directory.query, g)}
                >
                  Pausar
                </Button>
              </li>
            ))}
          </ul>
        </CrmDialog>
      )}
    </details>
  );
}
