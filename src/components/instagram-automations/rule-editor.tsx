"use client";
import { suggestInstagramRule } from "@/server/instagram/automation-suggestion";
import { InstagramFilePicker } from "./file-picker";
import { useId, useRef, useState, type ReactNode } from "react";
import {
  GitBranch,
  MessageCircle,
  Send,
  Images,
  Zap,
  Users,
  Sparkles,
  Paperclip,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmojiPicker } from "@/components/inbox/emoji-picker";
import {
  instagramMessageVariables,
  type InstagramRuleSettings,
  type InstagramButtons,
} from "@/lib/instagram-automations";
import type { InstagramStage } from "@/server/instagram/automation-store";
import { InstagramAgentFields } from "./agent-fields";

const selectClass =
  "min-h-10 min-w-0 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm";
const textClass = selectClass + " min-h-20 resize-y";
const panelClass = "absolute left-0 top-10 z-40 w-full max-w-[365px]";
export function Section({
  title,
  icon,
  children,
  action,
}: {
  title: string;
  icon: ReactNode;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-3 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 font-bold tracking-tight">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
            {icon}
          </span>
          {title}
        </h2>
        {action}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4">{children}</div>
    </section>
  );
}

function AutomationMessageField({
  label,
  value,
  onChange,
  placeholder,
  help,
  required,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  help?: string;
  required?: boolean;
}) {
  const id = useId();
  const bytes = new TextEncoder().encode(value).length;
  const editor = useRef<HTMLTextAreaElement>(null);
  function insert(token: string) {
    const field = editor.current;
    const start = field?.selectionStart ?? value.length;
    const end = field?.selectionEnd ?? start;
    const updated = value.slice(0, start) + token + value.slice(end);
    if (updated.length > 1000) return;
    onChange(updated);
    requestAnimationFrame(() => {
      editor.current?.focus();
      editor.current?.setSelectionRange(
        start + token.length,
        start + token.length,
      );
    });
  }
  return (
    <div className="relative grid grid-cols-1 min-w-0 gap-1.5">
      <label
        htmlFor={id}
        className={
          ["Resposta pública", "Primeira mensagem no Direct"].includes(label)
            ? "sr-only"
            : "text-sm font-medium"
        }
      >
        {label}
      </label>
      {help && (
        <p id={id + "-help"} className="text-xs text-muted-foreground">
          {help}
        </p>
      )}
      <div className="grid min-w-0 rounded-xl border border-input">
        <textarea
          id={id}
          ref={editor}
          aria-describedby={help ? id + "-help" : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={1000}
          required={required}
          placeholder={placeholder}
          className={
            textClass + " rounded-b-none border-0 focus-visible:ring-inset"
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-1 border-t bg-muted/40 px-2 py-1">
          <div className="flex min-w-0 items-center gap-1">
            <EmojiPicker
              triggerLabel={"Inserir emoji em " + label.toLowerCase()}
              panelClassName={panelClass}
              disabled={false}
              onSelect={insert}
            />
            <select
              aria-label={"Inserir variável em " + label.toLowerCase()}
              value=""
              className="min-h-8 w-[145px] max-w-full rounded-lg border border-input bg-background px-2 text-xs font-medium"
              onChange={(event) => {
                if (event.target.value)
                  insert("{{" + event.target.value + "}}");
              }}
            >
              <option value="">Inserir variável</option>
              {instagramMessageVariables.map((variable) => (
                <option key={variable.key} value={variable.key}>
                  {variable.label}
                </option>
              ))}
            </select>
          </div>
          <span
            className={
              bytes > 1000
                ? "text-xs text-danger-text"
                : "text-xs text-muted-foreground"
            }
          >
            {bytes} / 1.000 bytes
          </span>
        </div>
      </div>
    </div>
  );
}

export function InstagramRuleEditor({
  value,
  onChange,
  stages,
  disabled = false,
  publication,
  tab,
  navigate,
  variant = 0,
  chooseVariant,
  onFileName,
}: {
  value: InstagramRuleSettings;
  onChange: (value: InstagramRuleSettings) => void;
  stages: InstagramStage[];
  disabled?: boolean;
  publication?: ReactNode;
  tab?: number;
  navigate?: (tab: number) => void;
  variant?: number;
  onFileName?: (id: string, label: string) => void;
  chooseVariant?: (index: number) => void;
}) {
  const {
    match,
    privateText,
    publicText,
    publicVariants: variants = [],
    funnelId: funnel,
    entryStageId: entry,
    continuation,
  } = value;
  const update = (change: Partial<InstagramRuleSettings>) =>
    onChange({ ...value, ...change });
  const funnels = [
    ...new Map(
      stages.map((stage) => [stage.funnel_id, stage.funnel]),
    ).entries(),
  ];
  const [editing, setEditing] = useState(!value.keywords.length);
  const [ai, setAi] = useState(false);
  const visible = (index: number) => tab === undefined || tab === index;
  const matchingStages = stages.filter((stage) => stage.funnel_id === funnel);
  return (
    <fieldset
      disabled={disabled}
      className="grid min-w-0 gap-4 [overflow-wrap:anywhere] [&_label]:min-w-0 [&_button]:max-w-full [&_button]:whitespace-normal [&_select]:min-w-0 [&_button]:h-auto [&_button]:min-h-9"
    >
      <div data-pane="0" hidden={!visible(0)}>
        <Section
          title="Publicações da automação"
          icon={<Images size={17} aria-hidden />}
        >
          <label className="grid gap-1.5 text-sm font-medium">
            Nome da regra
            <Input
              name="name"
              value={value.name}
              onChange={(event) => update({ name: event.target.value })}
              placeholder="Interessados no lançamento"
              maxLength={120}
              required
            />
          </label>
          {publication}
          <label className="grid gap-1.5 text-sm font-medium">
            Repetição para a mesma pessoa
            <select
              name="repeat"
              className={selectClass}
              value={value.repeat ?? "once"}
              onChange={(e) =>
                update({
                  repeat: e.target.value as InstagramRuleSettings["repeat"],
                })
              }
            >
              <option value="once">Uma vez por automação</option>
              <option value="day">Novo comentário após 24 horas</option>
              <option value="hour">Novo comentário após uma hora</option>
            </select>
          </label>
        </Section>
      </div>
      <div data-pane="1" hidden={!visible(1)}>
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <Section
            title="Gatilhos do comentário"
            icon={<Zap size={17} />}
            action={
              tab !== undefined && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-brand-text"
                  disabled={editing && !value.keywords.length}
                  onClick={() => setEditing(!editing)}
                >
                  <Pencil size={14} />
                  {editing ? "Concluir" : "Editar"}
                </Button>
              )
            }
          >
            {!!value.keywords.length && (
              <div className="flex flex-wrap gap-2">
                {value.keywords.map((k, i) => (
                  <span
                    key={i}
                    className="min-w-0 rounded-lg bg-brand-tint px-2 py-1 text-sm font-semibold text-brand-text"
                  >
                    {k}
                  </span>
                ))}
              </div>
            )}
            <div hidden={tab !== undefined && !editing}>
              <div className="grid gap-3 sm:grid-cols-2">
                <KeywordField
                  value={value.keywords}
                  onChange={(keywords) => update({ keywords })}
                />
                <label className="grid gap-1.5 text-sm font-medium">
                  Correspondência
                  <select
                    value={match}
                    onChange={(event) =>
                      update({ match: event.target.value as typeof match })
                    }
                    className={selectClass}
                  >
                    <option value="exact">Frase exata</option>
                    <option value="phrase">Contém a frase inteira</option>
                  </select>
                </label>
              </div>
            </div>
            {tab !== undefined && !editing && (
              <p className="text-xs text-muted-foreground">
                {match === "exact" ? "Frase exata" : "Contém a frase inteira"} ·
                Basta corresponder a um dos gatilhos.
              </p>
            )}
          </Section>
          <Section
            title="Primeira mensagem no Direct"
            icon={<Send size={17} aria-hidden />}
            action={
              tab !== undefined && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-brand-text"
                  size="sm"
                  aria-expanded={ai}
                  onClick={() => setAi(!ai)}
                >
                  <Sparkles size={15} /> Sugerir com IA
                </Button>
              )
            }
          >
            {ai && (
              <DirectSuggestion
                onApply={(privateText) => {
                  update({ privateText });
                  setAi(false);
                }}
              />
            )}
            <AutomationMessageField
              label="Primeira mensagem no Direct"
              value={privateText}
              onChange={(privateText) => update({ privateText })}
              required
              placeholder="Oi, {{primeiro_nome}}! Aqui estão os detalhes que você pediu."
            />
            {navigate && value.steps?.some((s) => s.type === "file") && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => navigate(2)}
              >
                <Paperclip size={15} /> Ver arquivos na sequência
              </Button>
            )}
          </Section>
          <Section
            title="Resposta pública"
            icon={<MessageCircle size={17} />}
            action={
              <span className="rounded-full bg-brand-tint px-2 py-1 text-xs text-brand-text">
                {publicText?.trim() ? "Configurada" : "Opcional"}
              </span>
            }
          >
            {chooseVariant && (
              <div className="flex flex-wrap gap-2">
                {[publicText, ...variants].map((_, i) => (
                  <Button
                    key={i}
                    type="button"
                    size="sm"
                    variant={variant === i ? "secondary" : "outline"}
                    aria-pressed={variant === i}
                    onClick={() => chooseVariant(i)}
                  >
                    Variação {i + 1}
                  </Button>
                ))}
              </div>
            )}
            <div hidden={!!chooseVariant && variant !== 0} data-variation="0">
              <AutomationMessageField
                label="Resposta pública"
                value={publicText ?? ""}
                onChange={(text) => update({ publicText: text || null })}
                help="Opcional. Só será publicada após o envio do Direct."
                placeholder="Enviei os detalhes no Direct!"
              />
            </div>
            {variants.map((text, i) => (
              <div
                key={i}
                hidden={!!chooseVariant && variant !== i + 1}
                data-variation={i + 1}
              >
                <div className="grid gap-1">
                  <AutomationMessageField
                    label={`Variação pública ${i + 2}`}
                    required
                    value={text}
                    placeholder="Te mandei uma mensagem! 😊"
                    onChange={(next) =>
                      update({
                        publicVariants: variants.map((old, index) =>
                          index === i ? next : old,
                        ),
                      })
                    }
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="justify-self-end"
                    onClick={() => {
                      chooseVariant?.(0);
                      update({
                        publicVariants: variants.filter(
                          (_, index) => index !== i,
                        ),
                      });
                    }}
                  >
                    Remover variação
                  </Button>
                </div>
              </div>
            ))}
            {publicText?.trim() && variants.length < 4 && (
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                onClick={() => {
                  chooseVariant?.(variants.length + 1);
                  update({ publicVariants: [...variants, ""] });
                }}
              >
                Adicionar variação pública
              </Button>
            )}
            {variants.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Cada comentário recebe uma das respostas públicas.
              </p>
            )}
          </Section>
        </div>
      </div>
      <div data-pane="3" hidden={!visible(3)}>
        <div className="grid min-w-0 gap-4">
          <Section
            title="Funil de vendas"
            icon={<GitBranch size={17} aria-hidden />}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5 text-sm font-medium">
                Funil de vendas
                <select
                  required
                  className={selectClass}
                  value={funnel}
                  onChange={(event) =>
                    update({
                      funnelId: event.target.value,
                      entryStageId: "",
                      continuation: continuation && {
                        ...continuation,
                        toStageId: "",
                      },
                    })
                  }
                >
                  <option value="">Selecione</option>
                  {funnels.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5 text-sm font-medium">
                Etapa ao comentar
                <select
                  required
                  className={selectClass}
                  value={entry}
                  onChange={(event) =>
                    update({
                      entryStageId: event.target.value,
                      continuation: continuation && {
                        ...continuation,
                        toStageId: "",
                      },
                    })
                  }
                >
                  <option value="">Selecione</option>
                  {matchingStages.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="grid gap-1.5 text-sm font-medium">
              Mover negociações existentes a partir de
              <select
                name="from"
                className={selectClass}
                value={value.fromStageId ?? ""}
                onChange={(e) =>
                  update({ fromStageId: e.target.value || null })
                }
              >
                <option value="">
                  Manter negociações existentes na etapa atual
                </option>
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.funnel} · {stage.name}
                  </option>
                ))}
              </select>
            </label>
          </Section>
          <Section title="Equipe e atendimento" icon={<Users size={17} />}>
            {" "}
            <InstagramAgentFields
              value={value}
              onChange={onChange}
              disabled={disabled}
            />
          </Section>
        </div>
      </div>
      <div data-pane="2" hidden={!visible(2)}>
        <div className="grid min-w-0 gap-4">
          {(!value.steps?.length || value.buttonMode === "immediate") && (
            <Section title="Botões e continuação" icon={<Send size={17} />}>
              {(!value.steps?.length || value.buttonMode === "immediate") && (
                <ButtonEditor value={value} update={update} />
              )}
              <p className="text-xs text-muted-foreground">
                Quando quiser definir um texto alternativo, use{" "}
                <code>{"{{usuario|por aqui}}"}</code>.
              </p>
              {!value.steps?.length && (
                <label className="flex items-start gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    className="mt-1 accent-primary"
                    checked={!!continuation}
                    onChange={(event) =>
                      update({
                        continuation: event.target.checked
                          ? { keywords: [], toStageId: "", text: null }
                          : null,
                      })
                    }
                  />{" "}
                  Continuar quando a pessoa responder no Direct
                </label>
              )}
              {continuation && (
                <div className="grid gap-3 rounded-xl border bg-muted/40 p-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <KeywordField
                      next
                      value={continuation.keywords}
                      onChange={(keywords) =>
                        update({ continuation: { ...continuation, keywords } })
                      }
                    />
                    <label className="grid gap-1.5 text-sm font-medium">
                      Mover da etapa de entrada para
                      <select
                        key={funnel + entry}
                        name="next-stage"
                        className={selectClass}
                        value={continuation.toStageId}
                        onChange={(e) =>
                          update({
                            continuation: {
                              ...continuation,
                              toStageId: e.target.value,
                            },
                          })
                        }
                        required
                      >
                        <option value="">Selecione</option>
                        {matchingStages
                          .filter((stage) => stage.id !== entry)
                          .map((stage) => (
                            <option key={stage.id} value={stage.id}>
                              {stage.name}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <AutomationMessageField
                    label="Próxima mensagem no Direct"
                    value={continuation.text ?? ""}
                    onChange={(text) =>
                      update({
                        continuation: { ...continuation, text: text || null },
                      })
                    }
                    placeholder="Opcional"
                  />
                </div>
              )}
            </Section>
          )}
          <SequenceEditor
            onFileName={onFileName}
            value={value}
            update={update}
            stages={matchingStages}
            disabled={disabled}
          />
        </div>
      </div>
    </fieldset>
  );
}

function KeywordField({
  value,
  onChange,
  next,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  next?: boolean;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value.join(", "));
  const split = (raw: string) =>
    raw
      .split(/[,\n]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  const current =
    split(draft).join(", ") === value.join(", ") ? draft : value.join(", ");
  function change(raw: string) {
    setDraft(raw);
    onChange(split(raw));
  }
  return (
    <div className="relative grid grid-cols-1 min-w-0 gap-1.5 text-sm font-medium">
      <label htmlFor={id}>
        {next ? "Palavras-chave no Direct" : "Palavras-chave"}
      </label>
      <div className="flex min-w-0 items-center gap-1">
        <Input
          id={id}
          value={current}
          onChange={(event) => change(event.target.value)}
          required
          placeholder={next ? "sim, eu quero" : "eu quero, tenho interesse"}
        />
        <EmojiPicker
          triggerLabel="Adicionar gatilho de emoji"
          panelClassName={panelClass}
          disabled={value.length >= 12}
          onSelect={(emoji) => change([...value, emoji].join(", "))}
        />
      </div>
      <span className="text-xs font-normal text-muted-foreground">
        Separe até 12 palavras, frases ou emojis por vírgula. Basta corresponder
        a uma delas.
      </span>
    </div>
  );
}

function ButtonEditor({
  inStep = false,
  value,
  update,
}: {
  value: InstagramRuleSettings;
  update: (change: Partial<InstagramRuleSettings>) => void;
  inStep?: boolean;
}) {
  const buttons = value.buttons ?? [];
  const links = buttons[0]?.type === "url";
  const immediate = value.buttonMode === "immediate";
  function replace(index: number, item: InstagramButtons[number]) {
    update({
      buttons: buttons.map((button, i) => (i === index ? item : button)),
    });
  }
  function add(type: InstagramButtons[number]["type"]) {
    const button =
      type === "url"
        ? { type, label: "", url: "" }
        : { type, label: type === "human" ? "Falar com atendente" : "" };
    update({ buttons: [...buttons, button] });
  }
  return (
    <div className="grid min-w-0 gap-3 rounded-xl border bg-muted/30 p-3">
      <h3 className="text-sm font-semibold">Botões no Direct</h3>
      <p className="text-xs text-muted-foreground">
        Até três links ou três respostas rápidas. Para trocar de formato, remova
        os botões atuais.
      </p>
      {buttons.map((button, i) => (
        <div
          key={i}
          className="grid min-w-0 gap-2 rounded-xl border bg-card p-3"
        >
          <label className="grid gap-1 text-sm">
            {button.type === "url"
              ? "Título do link"
              : button.type === "human"
                ? "Encaminhar para a equipe"
                : "Resposta rápida"}
            <Input
              required
              maxLength={20}
              value={button.label}
              placeholder={links ? "Ver oferta" : "Quero saber mais"}
              onChange={(e) => replace(i, { ...button, label: e.target.value })}
            />
          </label>
          {button.type === "url" && (
            <label className="grid gap-1 text-sm">
              URL segura
              <Input
                required
                type="url"
                pattern="https://.+"
                maxLength={2048}
                value={button.url}
                placeholder="https://…"
                onChange={(e) => replace(i, { ...button, url: e.target.value })}
              />
              <span className="text-xs text-muted-foreground">
                Use o link do site, checkout, agenda ou WhatsApp
                (https://wa.me/…). O link rastreado vale por 30 dias.
              </span>
            </label>
          )}
          <Button
            type="button"
            variant="outline"
            className="justify-self-end"
            onClick={() =>
              update(
                buttons.length === 1
                  ? {
                      buttons: undefined,
                      buttonMode: undefined,
                      buttonText: undefined,
                    }
                  : { buttons: buttons.filter((_, index) => i !== index) },
              )
            }
          >
            Remover botão
          </Button>
        </div>
      ))}
      {buttons.length < 3 && (
        <div className="flex flex-wrap gap-2">
          {(!buttons.length || links) && (
            <Button type="button" variant="outline" onClick={() => add("url")}>
              Adicionar link
            </Button>
          )}
          {!links && (
            <Button
              type="button"
              variant="outline"
              onClick={() => add("reply")}
            >
              Resposta rápida
            </Button>
          )}
          {!links && !buttons.some((b) => b.type === "human") && (
            <Button
              type="button"
              variant="outline"
              onClick={() => add("human")}
            >
              Atendimento humano
            </Button>
          )}
        </div>
      )}
      {!inStep && links && (
        <label className="grid min-w-0 gap-1 text-sm font-medium">
          Quando enviar
          <select
            className={selectClass}
            value={value.buttonMode ?? "after_reply"}
            onChange={(e) =>
              update({
                buttonMode: e.target
                  .value as InstagramRuleSettings["buttonMode"],
              })
            }
          >
            <option value="after_reply">
              Depois da resposta (recomendado)
            </option>
            <option value="immediate">No primeiro Direct</option>
          </select>
        </label>
      )}
      {!inStep &&
        !!buttons.length &&
        (immediate ? (
          <p role="alert" className="text-sm text-danger-text">
            O Instagram pode recusar botões para quem não segue a conta e
            consumir a única tentativa. Use até 640 caracteres.
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              Peça uma resposta na primeira mensagem.{" "}
              {value.continuation
                ? "Os botões acompanham a continuação após a palavra-chave e a mudança de etapa."
                : "Os botões seguem após a primeira resposta no Direct."}{" "}
              {!links &&
                "Ao tocar na opção, a pessoa envia o título como mensagem."}
            </p>
            {!value.continuation?.text && (
              <AutomationMessageField
                label="Mensagem com os botões"
                value={value.buttonText ?? ""}
                onChange={(text) => update({ buttonText: text || undefined })}
                placeholder="Escolha uma opção abaixo."
              />
            )}
          </>
        ))}
    </div>
  );
}

type Step = NonNullable<InstagramRuleSettings["steps"]>[number];
const stepLabels = {
  message: "Mensagem e botões",
  file: "Enviar arquivo",
  move: "Mover no funil",
  wait: "Aguardar resposta",
  human: "Encaminhar para a equipe",
  agent: "Seguir atendimento do canal",
};
function SequenceEditor({
  onFileName,
  value,
  update,
  stages,
  disabled,
}: {
  value: InstagramRuleSettings;
  update: (patch: Partial<InstagramRuleSettings>) => void;
  stages: InstagramStage[];
  onFileName?: (id: string, label: string) => void;
  disabled: boolean;
}) {
  const steps = value.steps ?? [];
  const conflict =
    !!value.continuation ||
    (!!value.buttons?.length && value.buttonMode !== "immediate");
  const save = (steps: Step[]) =>
    update({ steps: steps.length ? steps : undefined });
  const replace = (i: number, item: Step) =>
    save(steps.map((s, index) => (index === i ? item : s)));
  const reorder = (i: number, delta: number) => {
    const next = [...steps];
    const [item] = next.splice(i, 1);
    if (item) next.splice(i + delta, 0, item);
    save(next);
  };
  const last = steps.at(-1);
  return (
    <Section
      title="Sequência no Direct"
      icon={<GitBranch size={17} aria-hidden />}
    >
      <p className="text-xs text-muted-foreground">
        Começa quando a pessoa responde ao primeiro Direct. Para exigir uma
        palavra específica, comece com “Aguardar resposta”. Até 12 ações e três
        envios por resposta.
      </p>
      {conflict && (
        <div className="grid gap-2">
          <p className="text-sm">
            Você pode transformar a continuação e os botões já configurados em
            ações editáveis.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              const next: Step[] = [];
              const c = value.continuation;
              if (c)
                next.push(
                  { type: "wait", keywords: c.keywords },
                  { type: "move", toStageId: c.toStageId },
                );
              const moveButtons =
                value.buttonMode !== "immediate" && !!value.buttons?.length;
              if (c?.text || moveButtons)
                next.push({
                  type: "message",
                  text:
                    c?.text || value.buttonText || "Escolha uma opção abaixo.",
                  buttons: moveButtons ? value.buttons : undefined,
                });
              update({
                steps: next,
                continuation: null,
                ...(moveButtons
                  ? {
                      buttons: undefined,
                      buttonMode: undefined,
                      buttonText: undefined,
                    }
                  : {}),
              });
            }}
          >
            Converter em sequência
          </Button>
        </div>
      )}
      {steps.map((s, i) => (
        <div
          key={i}
          className="grid min-w-0 grid-cols-1 gap-3 rounded-xl border bg-muted/30 p-3"
        >
          <strong className="text-sm">
            {i + 1} · {stepLabels[s.type]}
          </strong>
          {s.type === "message" && (
            <>
              <AutomationMessageField
                label={"Texto da ação " + (i + 1)}
                required
                value={s.text}
                onChange={(text) => replace(i, { ...s, text })}
                placeholder="Escreva a mensagem"
              />
              <ButtonEditor
                inStep
                value={{ ...value, buttons: s.buttons }}
                update={(patch) => replace(i, { ...s, buttons: patch.buttons })}
              />
            </>
          )}
          {s.type === "move" && (
            <label className="grid gap-1 text-sm">
              Etapa de destino
              <select
                required
                value={s.toStageId}
                className={selectClass}
                onChange={(e) =>
                  replace(i, { ...s, toStageId: e.target.value })
                }
              >
                <option value="">Selecione</option>
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {s.type === "file" && (
            <InstagramFilePicker
              onFileName={onFileName}
              value={s.fileId}
              disabled={disabled}
              onChange={(fileId) => replace(i, { ...s, fileId })}
              asLink={!!s.asLink}
              onModeChange={(asLink) => replace(i, { ...s, asLink })}
            />
          )}
          {s.type === "agent" && (
            <p className="text-xs">
              Encerra a sequência e entrega a resposta atual ao fluxo normal do
              canal, respeitando o agente preferencial, as permissões e as
              pausas.
            </p>
          )}
          {s.type === "wait" && (
            <>
              <label className="flex gap-2 text-sm">
                <input
                  type="checkbox"
                  className="!size-4 shrink-0 accent-primary"
                  checked={!!s.keywords.length}
                  onChange={(e) =>
                    replace(i, {
                      ...s,
                      keywords: e.target.checked ? ["sim"] : [],
                    })
                  }
                />
                Exigir palavra-chave ou emoji
              </label>
              {!!s.keywords.length && (
                <KeywordField
                  next
                  value={s.keywords}
                  onChange={(keywords) =>
                    replace(i, {
                      ...s,
                      keywords: keywords.length ? keywords : [""],
                    })
                  }
                />
              )}
              <p className="text-xs">
                Sem filtro, qualquer resposta afirmativa ou neutra continua. Uma
                recusa interrompe os envios.
              </p>
              {(!steps[i + 1] || steps[i + 1]?.type === "wait") && (
                <p role="alert" className="text-sm text-danger-text">
                  Adicione uma ação após a espera.
                </p>
              )}
            </>
          )}
          <div className="flex flex-wrap justify-end gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!i}
              onClick={() => reorder(i, -1)}
            >
              Subir
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={i === steps.length - 1}
              onClick={() => reorder(i, 1)}
            >
              Descer
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => save(steps.filter((_, index) => index !== i))}
            >
              Remover
            </Button>
          </div>
        </div>
      ))}
      {!conflict &&
        steps.length < 12 &&
        last?.type !== "human" &&
        last?.type !== "agent" && (
          <label className="grid gap-1 text-sm font-medium">
            Adicionar ação
            <select
              className={selectClass}
              value=""
              onChange={(e) => {
                const type = e.target.value as Step["type"];
                const item: Step =
                  type === "message"
                    ? { type, text: "" }
                    : type === "file"
                      ? { type, fileId: "" }
                      : type === "move"
                        ? { type, toStageId: "" }
                        : type === "wait"
                          ? { type, keywords: [] }
                          : { type };
                save([...steps, item]);
              }}
            >
              <option value="" disabled>
                Selecione uma ação
              </option>
              {Object.entries(stepLabels).map(([k, v]) => (
                <option
                  key={k}
                  value={k}
                  disabled={
                    k === "wait" &&
                    (last?.type === "wait" || steps.length === 11)
                  }
                >
                  {v}
                </option>
              ))}
            </select>
          </label>
        )}
    </Section>
  );
}

function DirectSuggestion({ onApply }: { onApply: (text: string) => void }) {
  const [caption, setCaption] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [text, setText] = useState("");
  return (
    <div className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
      <label className="grid gap-2">
        Legenda ou contexto da publicação
        <textarea
          disabled={busy}
          className={textClass}
          maxLength={10000}
          value={caption}
          onChange={(e) => {
            setCaption(e.target.value);
            setText("");
            setError("");
          }}
        />
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={busy || !caption.trim()}
        onClick={async () => {
          setBusy(true);
          setError("");
          setText("");
          try {
            const data = await suggestInstagramRule({ caption, link: "" });
            if ("error" in data) setError(data.error || "Revise a legenda.");
            else setText(data.rule.privateText);
          } catch {
            setError("Não foi possível gerar a sugestão.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Gerando…" : "Gerar sugestão"}
      </Button>
      {error && <p role="alert">{error}</p>}
      {text && (
        <>
          <p>{text}</p>
          <Button type="button" onClick={() => onApply(text)}>
            Usar no lugar do texto atual
          </Button>
        </>
      )}
    </div>
  );
}
