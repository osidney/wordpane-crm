"use client";

import { useCallback, useEffect, useState } from "react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useRouter } from "next/navigation";
import {
  Eye,
  Send,
  Images,
  MessagesSquare,
  GitBranch,
  Users,
  Workflow,
  Save,
  ShieldCheck,
  RotateCcw,
  CheckCircle2,
  MessageCircle,
  Paperclip,
  FlaskConical,
  ArrowRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  instagramRuleSchema,
  matchesInstagramKeyword,
  renderInstagramAutomationMessage,
  type InstagramRuleSettings,
} from "@/lib/instagram-automations";
import type {
  InstagramRule,
  InstagramStage,
} from "@/server/instagram/automation-store";
import { InstagramRuleEditor, Section } from "./rule-editor";
import { PostPicker } from "./post-picker";
import { instagramAction } from "./actions";

const selectClass =
  "min-h-10 min-w-0 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm";
const tabs = [
  { label: "Publicações", icon: Images },
  { label: "Mensagens", icon: MessagesSquare },
  { label: "Sequência", icon: GitBranch },
  { label: "Funil e equipe", icon: Users },
];
export function InstagramAutomationBuilder({
  base,
  rule,
  stages,
  connection,
  account,
}: {
  base: string;
  rule?: InstagramRule;
  stages: InstagramStage[];
  connection: string;
  account?: string | null;
}) {
  const router = useRouter();
  const saved = rule?.settings;
  const [post, setPost] = useState(
    saved?.postIds?.join(", ") ?? saved?.postId ?? "",
  );
  const posts = post
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const [scope, setScope] = useState(
    saved ? (saved.postId ? "post" : saved.futureOnly ? "future" : "all") : "",
  );
  const [value, setValue] = useState<InstagramRuleSettings>(
    saved ?? {
      name: "",
      keywords: [],
      match: "exact",
      postId: null,
      privateText: "",
      publicText: null,
      repeat: "once",
      funnelId: "",
      entryStageId: "",
      fromStageId: null,
      continuation: null,
    },
  );
  const { name, keywords, match, privateText, continuation } = value;
  const publicText = value.publicText ?? "";
  const nextText = continuation?.text ?? "";
  const [exampleIdentity, setExampleIdentity] = useState("all");
  const renderPreview = (text: string) =>
    renderInstagramAutomationMessage(text, {
      fullName: exampleIdentity === "all" ? "Ana Lima" : null,
      username: exampleIdentity !== "none" ? "analima" : null,
      account: account || "minhaempresa",
      automation: name || "Nome da automação",
    });
  const [preview, setPreview] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const validPreview = preview.trim()
    ? matchesInstagramKeyword(preview, keywords, match)
    : null;
  const [tab, setTab] = useState(0);
  const [variant, setVariant] = useState(0);
  const [review, setReview] = useState(false);
  const scopeLabel =
    scope === "post"
      ? posts.length +
        (posts.length === 1
          ? " publicação selecionada"
          : " publicações selecionadas")
      : scope === "future"
        ? "Publicações futuras"
        : scope === "all"
          ? "Todas as publicações"
          : "Selecione as publicações";
  const response =
    variant === 0 ? publicText : value.publicVariants?.[variant - 1];
  const stage = stages.find((s) => s.id === value.entryStageId);
  const navigate = (index: number) => {
    setTab(index);
    requestAnimationFrame(() =>
      document.getElementById("ig-nav")?.scrollIntoView({ block: "nearest" }),
    );
  };
  const [fileNames, setFileNames] = useState<Record<string, string>>({});

  const rememberFile = useCallback(
    (id: string, label: string) =>
      setFileNames((old) =>
        old[id] === label ? old : { ...old, [id]: label },
      ),
    [],
  );
  return (
    <form
      noValidate
      className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1.68fr)_minmax(21rem,1fr)]"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const publish =
          submitter instanceof HTMLButtonElement &&
          submitter.value === "publish";
        const invalid = event.currentTarget.querySelector<HTMLElement>(
          ":invalid:not(fieldset)",
        );
        if (invalid) {
          setReview(false);
          navigate(
            Number(
              invalid.closest<HTMLElement>("[data-pane]")?.dataset.pane ?? 0,
            ),
          );
          const index =
            invalid.closest<HTMLElement>("[data-variation]")?.dataset.variation;
          if (index) setVariant(Number(index));
          requestAnimationFrame(() => {
            invalid.focus();
            if (
              invalid instanceof HTMLInputElement ||
              invalid instanceof HTMLTextAreaElement ||
              invalid instanceof HTMLSelectElement
            )
              invalid.reportValidity();
          });
          return;
        }
        const result = instagramRuleSchema.safeParse({
          ...value,
          postId: scope === "post" ? (posts[0] ?? "") : null,
          postIds: scope === "post" && posts.length > 1 ? posts : undefined,
          futureOnly: scope === "future" ? true : undefined,
        });
        if (!scope || !result.success) {
          setReview(false);
          const field = !result.success
            ? result.error.issues[0]?.path[0]
            : null;
          if (field)
            navigate(
              ["name", "postId", "postIds", "repeat"].includes(String(field))
                ? 0
                : [
                      "privateText",
                      "publicText",
                      "publicVariants",
                      "keywords",
                      "match",
                    ].includes(String(field))
                  ? 1
                  : [
                        "funnelId",
                        "entryStageId",
                        "agentId",
                        "product",
                        "fromStageId",
                      ].includes(String(field))
                    ? 3
                    : 2,
            );
          setNotice(
            (!result.success &&
              result.error.issues.find((issue) => issue.code === "custom")
                ?.message) ||
              "Revise a publicação, as palavras-chave, os botões, os textos e as etapas escolhidas.",
          );
          return;
        }
        if (publish && !review) {
          setReview(true);
          return;
        }
        setReview(false);
        setBusy(publish ? "publish" : "draft");
        setNotice("");
        try {
          await instagramAction({
            action: "save",
            id: rule?.id,
            expectedUpdatedAt: rule?.updated_at,
            rule: result.data,
            connection,
            publish,
          });
          router.push(base);
          router.refresh();
        } catch (error) {
          setNotice(
            error instanceof Error ? error.message : "Não foi possível salvar.",
          );
        } finally {
          setBusy(null);
        }
      }}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 xl:col-span-2">
        <div className="flex min-w-0 flex-1 basis-72 items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-brand-tint text-brand-text">
            <Workflow />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="min-w-0 text-xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-2xl">
                {name.trim() || (rule ? "Editar automação" : "Nova automação")}
              </h2>
              <span className="rounded-full bg-muted px-2 py-1 text-xs font-semibold">
                {rule?.active_since ? "Ativa" : rule ? "Em edição" : "Rascunho"}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              {scopeLabel} · {keywords.length}{" "}
              {keywords.length === 1 ? "gatilho" : "gatilhos"} ·{" "}
              {value.repeat === "hour"
                ? "A cada hora"
                : value.repeat === "day"
                  ? "A cada 24 h"
                  : "Uma vez por pessoa"}
            </p>
          </div>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:w-auto">
          <Button
            type="submit"
            value="draft"
            variant="outline"
            className="h-auto min-h-10 whitespace-normal px-2 text-xs sm:px-4 sm:text-sm"
            disabled={!ready || !!busy || !stages.length}
          >
            <Save size={15} />
            {busy === "draft"
              ? "Salvando…"
              : rule?.active_since
                ? "Salvar e pausar"
                : "Salvar rascunho"}
          </Button>
          <Button
            type="submit"
            value="publish"
            className="h-auto min-h-10 whitespace-normal px-2 text-xs sm:px-4 sm:text-sm"
            disabled={!ready || !!busy || !stages.length}
          >
            <CheckCircle2 size={15} />
            {busy === "publish"
              ? "Publicando…"
              : rule?.active_since
                ? "Revisar alterações"
                : "Revisar e ativar"}
          </Button>
        </div>
        {(!stages.length || notice) && (
          <p
            role="alert"
            className="w-full rounded-xl border bg-danger-tint p-3 text-sm text-danger-text"
          >
            {!stages.length
              ? "Crie uma etapa aberta no funil de vendas para continuar."
              : notice}
          </p>
        )}
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4">
        <nav
          id="ig-nav"
          aria-label="Configuração da automação"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1 sm:grid-cols-4"
        >
          {tabs.map(({ label, icon: Icon }, i) => (
            <button
              type="button"
              key={label}
              onClick={() => navigate(i)}
              aria-current={tab === i ? "step" : undefined}
              className={
                "flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-1 text-xs font-semibold sm:text-sm " +
                (tab === i
                  ? "bg-card text-brand-text shadow-sm"
                  : "text-muted-foreground hover:bg-card")
              }
            >
              <Icon size={16} />
              {label}
            </button>
          ))}
        </nav>
        <InstagramRuleEditor
          tab={tab}
          navigate={navigate}
          variant={variant}
          chooseVariant={setVariant}
          onFileName={rememberFile}
          value={value}
          onChange={setValue}
          stages={stages}
          disabled={!!busy}
          publication={
            <>
              <label className="grid gap-1.5 text-sm font-medium">
                Publicação
                <select
                  required
                  value={scope}
                  className={selectClass}
                  onChange={(event) => setScope(event.target.value)}
                >
                  <option value="">Escolha onde a regra será aplicada</option>
                  <option value="post">Selecionar posts e Reels</option>
                  <option value="future">Somente publicações futuras</option>
                  <option value="all">Todas as publicações da conta</option>
                </select>
              </label>
              {scope === "future" && (
                <p className="text-xs text-muted-foreground">
                  Apenas posts e Reels com data de publicação confirmada pela
                  rede após a ativação mais recente da regra.
                </p>
              )}
              {scope === "post" && (
                <div className="grid min-w-0 gap-2">
                  <PostPicker
                    value={posts}
                    onChange={(ids) => setPost(ids.join(", "))}
                  />
                  <label className="grid gap-1.5 text-sm font-medium">
                    ID da mídia · separe vários por vírgula
                    <Input
                      value={post}
                      onChange={(event) => setPost(event.target.value)}
                      required
                      placeholder="Ex. 123, 456"
                      pattern="[0-9]{1,40}(, *[0-9]{1,40})*"
                      title="Informe os IDs numéricos separados por vírgulas"
                    />
                  </label>
                </div>
              )}
            </>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="flex items-center gap-1 text-xs text-muted-foreground xl:hidden"
            onClick={() => document.getElementById("ig-test")?.focus()}
          >
            <Eye size={16} />
            Testar regra
          </button>
          <span className="hidden items-center gap-2 text-xs text-muted-foreground xl:flex">
            <ShieldCheck size={16} />
            Prévia sem envios reais
          </span>
          {tab < 3 && (
            <Button
              variant="outline"
              type="button"
              onClick={() => navigate(tab + 1)}
            >
              Próximo · {tabs[tab + 1]?.label}
              <ArrowRight size={15} />
            </Button>
          )}
          {tab === 3 && (
            <Button
              disabled={!!busy || !ready || !stages.length}
              type="submit"
              value="publish"
            >
              Revisar automação
            </Button>
          )}
        </div>
      </div>
      <aside className="grid min-w-0 grid-cols-1 text-left [overflow-wrap:anywhere] xl:sticky xl:top-4 xl:max-h-[85dvh] xl:overflow-y-auto">
        <Section
          title="Testar regra"
          icon={<Eye size={17} />}
          action={
            <span className="flex items-center gap-1 rounded-full border bg-muted px-2 py-1 text-xs">
              <FlaskConical size={14} />
              Simulação
            </span>
          }
        >
          <label className="grid min-w-0 grid-cols-1 gap-1.5 text-sm font-medium">
            Comentário de exemplo
            <Input
              id="ig-test"
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              className="h-10 min-w-0 rounded-xl font-normal"
              value={preview}
              onChange={(e) => setPreview(e.target.value)}
              placeholder="Eu quero!"
            />
          </label>
          <label className="grid min-w-0 grid-cols-1 gap-1.5 text-sm font-medium">
            Dados do participante na prévia
            <select
              className={selectClass + " font-normal"}
              value={exampleIdentity}
              onChange={(event) => setExampleIdentity(event.target.value)}
            >
              <option value="all">Nome e usuário</option>
              <option value="username">Apenas usuário</option>
              <option value="none">Sem dados de perfil</option>
            </select>
          </label>

          {validPreview !== null && (
            <p
              role="status"
              className={
                "rounded-xl p-3 text-sm font-semibold " +
                (validPreview ? "bg-brand-tint text-brand-text" : "bg-muted")
              }
            >
              {validPreview
                ? "O comentário corresponde à regra."
                : "O comentário não corresponde à regra."}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-sm font-bold">
            Prévia da conversa
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-brand-text"
              onClick={() => {
                setPreview("");
                setExampleIdentity("all");
              }}
            >
              <RotateCcw size={14} />
              Reiniciar
            </Button>
          </div>
          {preview.trim() && (
            <div className="flex items-start gap-3 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted">
                {exampleIdentity === "none" ? "?" : "A"}
              </span>
              <div className="min-w-0">
                <strong>
                  {exampleIdentity === "all"
                    ? "Ana Lima · @analima"
                    : exampleIdentity === "username"
                      ? "@analima"
                      : "Visitante"}
                </strong>
                <p>{preview}</p>
              </div>
            </div>
          )}
          {validPreview === false ? (
            <p className="text-sm text-muted-foreground">
              Nenhuma resposta seria enviada.
            </p>
          ) : (
            <>
              {!privateText.trim() && !response?.trim() && (
                <p className="text-sm text-muted-foreground">
                  Configure as mensagens para visualizar as respostas aqui.
                </p>
              )}
              {response?.trim() && (
                <Bubble
                  title={
                    variant
                      ? "Variação pública " + (variant + 1)
                      : "Resposta pública"
                  }
                  kind="public"
                >
                  {renderPreview(response)}
                </Bubble>
              )}
              {privateText.trim() && (
                <Bubble title="Direct">
                  {renderPreview(privateText)}
                  {value.buttonMode === "immediate" && (
                    <Buttons buttons={value.buttons} />
                  )}
                </Bubble>
              )}
              {continuation ||
              value.steps?.length ||
              (value.buttons?.length && value.buttonMode !== "immediate") ? (
                <p className="rounded-lg bg-muted p-2 text-center text-xs">
                  Após resposta no Direct
                  {continuation ? " · " + continuation.keywords.join(", ") : ""}
                </p>
              ) : null}
              {value.buttonMode !== "immediate" && !!value.buttons?.length ? (
                <Bubble title="Botões no Direct">
                  {renderPreview(
                    nextText || value.buttonText || "Escolha uma opção abaixo.",
                  )}
                  <Buttons buttons={value.buttons} />
                </Bubble>
              ) : (
                nextText.trim() && (
                  <Bubble title="Continuação no Direct">
                    {renderPreview(nextText)}
                  </Bubble>
                )
              )}
              {value.steps?.map((s, i) =>
                s.type === "message" ? (
                  <Bubble key={i} title="Direct">
                    {s.text && renderPreview(s.text)}
                    <Buttons buttons={s.buttons} />
                  </Bubble>
                ) : s.type === "file" ? (
                  <Bubble
                    key={i}
                    title={s.asLink ? "Link no Direct" : "Arquivo no Direct"}
                    kind="file"
                  >
                    {fileNames[s.fileId] ||
                      (s.fileId
                        ? "Arquivo selecionado"
                        : "Selecione um arquivo")}
                  </Bubble>
                ) : (
                  <p
                    key={i}
                    className="text-center text-xs text-muted-foreground"
                  >
                    {s.type === "wait"
                      ? "Aguardar resposta · " +
                        (s.keywords.join(", ") || "sem filtro")
                      : s.type === "move"
                        ? "Mover para " +
                          (stages.find((x) => x.id === s.toStageId)?.name ||
                            "etapa a definir")
                        : s.type === "human"
                          ? "Encaminhar para a equipe"
                          : "Seguir atendimento do canal"}
                  </p>
                ),
              )}
            </>
          )}
          <p className="border-t pt-3 text-xs text-muted-foreground">
            Apenas você vê este teste. Nenhuma mensagem será enviada.
          </p>
        </Section>
      </aside>
      {review && (
        <CrmDialog
          title="Revisar automação"
          icon={Workflow}
          onClose={() => setReview(false)}
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setReview(false)}
              >
                Voltar à edição
              </Button>
              <Button type="submit" value="publish" disabled={!!busy}>
                {rule?.active_since
                  ? "Publicar alterações"
                  : "Ativar automação"}
              </Button>
            </>
          }
        >
          <div className="grid gap-3 text-sm [overflow-wrap:anywhere]">
            <strong>{name}</strong>
            <p>
              {account && "@" + account + " · "}
              {scopeLabel}
            </p>
            <p>
              {match === "exact" ? "Frase exata" : "Contém a frase inteira"} ·{" "}
              {keywords.join(", ")}
            </p>
            <p>
              {stage?.funnel} · {stage?.name}
            </p>
            <p className="rounded-lg bg-brand-tint p-3">
              {renderPreview(privateText)}
            </p>
            <p>
              {value.steps?.length ?? 0} ações na sequência ·{" "}
              {publicText.trim()
                ? "Com resposta pública"
                : "Sem resposta pública"}
            </p>
            <p>
              Ao publicar, comentários que correspondam à regra podem gerar
              envios reais.
            </p>
          </div>
        </CrmDialog>
      )}
    </form>
  );
}
function Buttons({ buttons }: { buttons: InstagramRuleSettings["buttons"] }) {
  return buttons?.map((button, i) => (
    <span
      key={i}
      className="mt-2 block rounded-lg border bg-card p-2 text-center text-brand-text"
    >
      {button.label || "Botão"}
    </span>
  ));
}
function Bubble({
  title,
  kind,
  children,
}: {
  title: string;
  kind?: "file" | "public";
  children: React.ReactNode;
}) {
  const Icon =
    kind === "public" ? MessageCircle : kind === "file" ? Paperclip : Send;
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-tint text-brand-text">
        <Icon size={16} />
      </span>
      <div
        className={
          "min-w-0 flex-1 rounded-2xl rounded-tl-sm p-3 " +
          (kind === "public" ? "bg-muted" : "bg-brand-tint")
        }
      >
        <h3 className="text-xs font-semibold text-brand-text">{title}</h3>
        <div className="mt-1 whitespace-pre-wrap text-sm leading-5">
          {children}
        </div>
      </div>
    </div>
  );
}
