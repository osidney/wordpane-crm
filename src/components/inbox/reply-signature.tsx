"use client";
import { useEffect, useRef, useState } from "react";
import { Signature, Plus, Pencil } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import {
  models,
  modelLabel,
  type Template,
  signatureText,
  effectiveModel,
  type Preference,
  type SignatureInfo,
} from "@/lib/reply-signature";
import { chatTool } from "./chat-layout";
import { cn } from "@/lib/utils";

function Templates({
  info,
  personal = false,
  change,
  update,
  editing,
  edit,
  disabled,
}: {
  info: SignatureInfo;
  personal?: boolean;
  change: (v: Preference) => void;
  update: (v: SignatureInfo) => void;
  editing: boolean;
  edit: (b: boolean) => void;
  disabled: boolean;
}) {
  const [id, select] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [remove, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const templates = info.templates ?? [];
  const mine = templates.filter((t) => t.personal === personal);
  function open(t?: Template) {
    select(t?.id ?? "");
    setTitle(t?.title ?? "");
    setBody(t?.body ?? "— {{nome}}\n{{empresa}}");
    confirm(false);
    fail("");
    edit(true);
  }
  function insert(token: string) {
    const el = input.current;
    if (!el) return;
    const pos = el.selectionStart;
    const text = body.slice(0, pos) + token + body.slice(el.selectionEnd);
    if (text.length > 400) return;
    setBody(text);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos + token.length, pos + token.length);
    });
  }
  async function save() {
    wait(true);
    fail("");
    try {
      const payload = remove
        ? { action: "delete", id, personal }
        : {
            action: id ? "update" : "create",
            id: id || undefined,
            personal,
            title: title.trim(),
            body: body.trim(),
          };
      const r = await fetch("/api/settings/reply-signature/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!r.ok) throw Error();
      const result = await r.json();
      const key = `custom:${result.id}` as const;
      const next = templates.filter((t) => t.id !== result.id);
      if (!remove)
        next.push({
          id: result.id,
          title: title.trim(),
          body: body.trim(),
          personal,
        });
      const standard = remove && info.standard === key ? "off" : info.standard;
      const choice = remove && info.choice === key ? "off" : info.choice;
      update({ ...info, templates: next, standard, choice });
      change(remove ? (personal ? choice : standard) : key);
      edit(false);
    } catch {
      fail(
        "Não foi possível alterar o modelo. Confira os campos e suas permissões.",
      );
    } finally {
      wait(false);
    }
  }
  const invalid = /[{}]/.test(
    body.replace(/{{(nome|primeiro_nome|empresa)}}/g, ""),
  );
  return (
    <fieldset
      disabled={disabled || busy}
      className="mb-3 grid min-w-0 gap-3 rounded-xl border bg-subtle p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{personal ? "Minhas assinaturas" : "Modelos da equipe"}</strong>
        {!editing && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => open()}
          >
            <Plus size={15} />
            Nova assinatura
          </Button>
        )}
      </div>
      {!editing ? (
        mine.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {mine.map((t) => (
              <button
                type="button"
                className="flex max-w-full items-center gap-2 rounded-lg border bg-card px-3 py-2 text-left text-xs"
                key={t.id}
                aria-label={"Editar " + t.title}
                onClick={() => open(t)}
              >
                <Pencil size={14} />
                <span className="truncate">{t.title}</span>
              </button>
            ))}
          </div>
        )
      ) : (
        <>
          {remove ? (
            <p role="alert">
              Excluir “{title}”? Quem usa este modelo passará a enviar sem
              assinatura. Mensagens anteriores serão preservadas.
            </p>
          ) : (
            <>
              <label className="grid gap-1">
                Nome da assinatura
                <input
                  autoFocus
                  className="min-w-0 rounded-lg border bg-card p-2"
                  maxLength={60}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex. Comercial"
                />
              </label>
              <label className="grid gap-1">
                Texto da assinatura
                <textarea
                  ref={input}
                  className="min-w-0 rounded-lg border bg-card p-2"
                  rows={4}
                  maxLength={400}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                />
              </label>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {[
                  ["nome", "Nome"],
                  ["primeiro_nome", "Primeiro nome"],
                  ["empresa", "Empresa"],
                ].map(([k, label]) => (
                  <button
                    type="button"
                    key={k}
                    className="rounded-full border bg-card px-2 py-1 text-brand-ink"
                    onClick={() => insert("{{" + k + "}}")}
                  >
                    + {label}
                  </button>
                ))}
                <span>{body.length}/400</span>
              </div>
              {invalid ? (
                <p role="alert">
                  Use apenas as variáveis acima entre chaves duplas.
                </p>
              ) : (
                <div className="rounded-xl bg-card p-3">
                  <strong className="text-xs text-brand-ink">Prévia</strong>
                  <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                    {signatureText("custom:preview", info.name, info.company, [
                      { id: "preview", title, body, personal },
                    ])}
                  </p>
                </div>
              )}
              <small>
                {personal
                  ? "Só você verá este modelo em suas conversas."
                  : "Modelo compartilhado com toda a equipe."}{" "}
                {id
                  ? "Ao salvar, as próximas mensagens que usam este modelo já terão o novo texto."
                  : personal
                    ? "Depois de criar, clique em Aplicar assinatura."
                    : "Para usar na equipe, clique em Salvar padrão após criar."}
              </small>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            {id && !remove && (
              <button
                type="button"
                className="mr-auto text-red-600"
                onClick={() => confirm(true)}
              >
                Excluir
              </button>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => (remove ? confirm(false) : edit(false))}
            >
              Cancelar edição
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!remove && (!body.trim() || !title.trim() || invalid)}
              onClick={save}
            >
              {remove
                ? "Confirmar exclusão"
                : id
                  ? "Salvar alterações"
                  : "Criar assinatura"}
            </Button>
          </div>
        </>
      )}
    </fieldset>
  );
}

function Choices({
  info,
  value,
  change,
  personal = false,
  disabled = false,
}: {
  info: SignatureInfo;
  value: Preference;
  change: (model: Preference) => void;
  personal?: boolean;
  disabled?: boolean;
}) {
  const options: Preference[] = [
    ...(personal ? ["inherit" as const] : []),
    ...models,
    ...(info.templates ?? []).map((t) => `custom:${t.id}` as const),
  ];
  return (
    <fieldset disabled={disabled} className="grid min-w-0 gap-2 sm:grid-cols-2">
      <legend className="sr-only">Modelo de assinatura</legend>
      {options.map((key) => {
        const model = key === "inherit" ? info.standard : key;
        return (
          <label
            key={key}
            className={cn(
              "flex min-w-0 items-start gap-3 rounded-xl border p-3 cursor-pointer",
              key === value ? "border-brand bg-brand-tint" : "bg-card",
            )}
          >
            <input
              type="radio"
              name="signature-model"
              value={key}
              className="mt-1 size-4 shrink-0 accent-brand"
              checked={value === key}
              onChange={() => change(key)}
            />
            <span className="min-w-0 text-sm [overflow-wrap:anywhere]">
              <strong>
                {key === "inherit"
                  ? "Seguir padrão"
                  : modelLabel(model, info.templates)}
              </strong>
              <span className="mt-1 block whitespace-pre-line text-xs text-text-2">
                {signatureText(
                  model,
                  info.name,
                  info.company,
                  info.templates,
                ) || "Apenas o texto da mensagem"}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

export function SignatureSettings({ info: initial }: { info: SignatureInfo }) {
  const [info, set] = useState(initial);
  const [editing, edit] = useState(false);
  const [model, choose] = useState<Preference>(info.standard);
  const [busy, wait] = useState(false);
  const [message, notify] = useState("");
  return (
    <section className="crm-card grid gap-4 rounded-2xl border bg-card p-4 sm:p-6">
      <h2 className="flex items-center gap-2 font-semibold">
        <Signature size={19} />
        Assinatura padrão da equipe
      </h2>
      <p className="text-sm text-text-2">
        Escolha “Sem assinatura” para começar com a opção desligada. Os outros
        modelos assinam respostas manuais de texto com o nome de quem envia. A
        prévia usa o seu perfil.
      </p>
      <Templates
        info={info}
        personal={false}
        change={(v) => {
          choose(v);
          notify("");
        }}
        update={set}
        editing={editing}
        edit={edit}
        disabled={busy}
      />
      {!editing && (
        <Choices
          disabled={busy}
          info={info}
          value={model}
          change={(v) => {
            choose(v);
            notify("");
          }}
        />
      )}
      <p className="text-sm text-text-2">
        Ao salvar, o padrão vale para conversas novas e existentes. Escolhas
        individuais têm preferência. Notas internas e respostas da IA continuam
        sem assinatura.
      </p>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <span role="status" className="text-sm">
          {message}
        </span>
        <Button
          disabled={busy || editing}
          onClick={async () => {
            wait(true);
            try {
              const r = await fetch("/api/settings/reply-signature", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ model }),
              });
              if (!r.ok) throw Error();
              notify("Padrão salvo para a equipe.");
            } catch {
              notify("Não foi possível salvar. Verifique suas permissões.");
            } finally {
              wait(false);
            }
          }}
        >
          Salvar padrão
        </Button>
      </div>
    </section>
  );
}

export function ReplySignature({
  id,
  disabled,
  onSaving,
}: {
  id: string;
  disabled: boolean;
  onSaving: (value: boolean) => void;
}) {
  const [info, set] = useState<SignatureInfo>();
  const [editing, edit] = useState(false);
  const [open, show] = useState(false);
  const [choice, choose] = useState<Preference>("inherit");
  const [error, fail] = useState("");
  const [retry, reload] = useState(0);
  const url = "/api/conversations/" + encodeURIComponent(id) + "/signature";
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data: SignatureInfo = await r.json();
        if (!ctrl.signal.aborted) {
          set(data);
          choose(data.choice);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          fail("Não foi possível consultar a assinatura.");
      });
    return () => ctrl.abort();
  }, [url, retry]);
  const enabled = !!info && effectiveModel(info) !== "off";
  async function save() {
    onSaving(true);
    fail("");
    try {
      const r = await fetch(url, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ choice }),
      });
      if (!r.ok) throw Error();
      set(await r.json());
      show(false);
    } catch {
      fail("Não foi possível salvar a assinatura. Tente novamente.");
    } finally {
      onSaving(false);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-label="Assinatura das respostas"
        aria-haspopup="dialog"
        aria-expanded={open}
        title={
          info
            ? "Assinatura · " + modelLabel(effectiveModel(info), info.templates)
            : "Assinatura das respostas"
        }
        className={cn(chatTool, enabled && "bg-brand-tint text-brand-ink")}
        disabled={disabled}
        onClick={() => {
          if (info) {
            choose(info.choice);
            fail("");
          }
          edit(false);
          show(true);
        }}
      >
        <Signature size={17} />
      </button>
      {open && (
        <CrmDialog
          title="Assinatura das respostas"
          icon={Signature}
          description="Sua escolha vale só para suas respostas de texto nesta conversa."
          busy={disabled}
          onClose={() => show(false)}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => show(false)}
              >
                Cancelar
              </Button>
              {info && !editing && (
                <Button type="button" disabled={disabled} onClick={save}>
                  Aplicar assinatura
                </Button>
              )}
            </>
          }
        >
          {info ? (
            <>
              <Templates
                info={info}
                personal
                change={choose}
                update={set}
                editing={editing}
                edit={edit}
                disabled={disabled}
              />
              {!editing && (
                <Choices
                  disabled={disabled}
                  personal
                  info={info}
                  value={choice}
                  change={choose}
                />
              )}
            </>
          ) : (
            !error && <p>Consultando assinatura…</p>
          )}
          {error && (
            <p role="alert">
              {error}{" "}
              {!info && (
                <Button
                  type="button"
                  onClick={() => {
                    fail("");
                    reload((x) => x + 1);
                  }}
                >
                  Tentar novamente
                </Button>
              )}
            </p>
          )}
        </CrmDialog>
      )}
    </>
  );
}
