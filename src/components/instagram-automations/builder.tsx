"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, GitBranch, MessageCircle, Send } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { instagramMessageVariables, instagramRuleSchema, matchesInstagramKeyword, renderInstagramAutomationMessage, type InstagramRuleSettings } from "@/lib/instagram-automations";
import type { InstagramRule, InstagramStage } from "@/server/instagram/automation-store";
import type { InstagramPostOption } from "@/server/instagram/send";
import { instagramAction, instagramAutomationEndpoint } from "./actions";

const selectClass = "min-h-10 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm";
const textClass = selectClass + " min-h-20 resize-y";
const keywords = (value: string) => value.split(/[,\n]+/).map(item => item.trim()).filter(Boolean);

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return <section className="min-w-0 overflow-hidden rounded-2xl border bg-card">
    <h2 className="flex items-center gap-2 border-b bg-muted px-5 py-4 font-semibold">{icon}{title}</h2>
    <div className="grid gap-4 p-5">{children}</div>
  </section>;
}

function AutomationMessageField({ label, value, onChange, placeholder, help, required }: {
  label: string; value: string; onChange: (value: string) => void; placeholder: string; help?: string; required?: boolean;
}) {
  const id = useId();
  const editor = useRef<HTMLTextAreaElement>(null);
  return <div className="grid gap-1.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <select aria-label={"Inserir variável em " + label.toLowerCase()} value=""
        className="min-h-8 rounded-lg border border-input bg-background px-2 text-xs font-medium"
        onChange={event => {
          if (!event.target.value) return;
          const field = editor.current;
          const token = "{{" + event.target.value + "}}";
          const start = field?.selectionStart ?? value.length;
          const end = field?.selectionEnd ?? start;
          const updated = value.slice(0, start) + token + value.slice(end);
          if (updated.length > 1000) return;
          onChange(updated);
          requestAnimationFrame(() => {
            editor.current?.focus();
            editor.current?.setSelectionRange(start + token.length, start + token.length);
          });
        }}>
        <option value="">Inserir variável</option>
        {instagramMessageVariables.map(variable => <option key={variable.key} value={variable.key}>{variable.label}</option>)}
      </select>
    </div>
    {help && <p id={id + "-help"} className="text-xs text-muted-foreground">{help}</p>}
    <textarea id={id} ref={editor} aria-describedby={help ? id + "-help" : undefined} value={value}
      onChange={event => onChange(event.target.value)} maxLength={1000} required={required} placeholder={placeholder} className={textClass} />
  </div>;
}

export function InstagramAutomationBuilder({ base, rule, stages, connection }: {
  base: string; rule?: InstagramRule; stages: InstagramStage[]; connection: string;
}) {
  const router = useRouter();
  const saved = rule?.settings;
  const [post, setPost] = useState(saved?.postId ?? "");
  const [scope, setScope] = useState(saved ? (saved.postId ? "post" : "all") : "");
  const [funnel, setFunnel] = useState(saved?.funnelId ?? "");
  const [entry, setEntry] = useState(saved?.entryStageId ?? "");
  const [match, setMatch] = useState<InstagramRuleSettings["match"]>(saved?.match ?? "exact");
  const [words, setWords] = useState(saved?.keywords.join(", ") ?? "");
  const [privateText, setPrivateText] = useState(saved?.privateText ?? "");
  const [publicText, setPublicText] = useState(saved?.publicText ?? "");
  const [nextText, setNextText] = useState(saved?.continuation?.text ?? "");
  const [exampleIdentity, setExampleIdentity] = useState("all");
  const [name, setName] = useState(saved?.name ?? "");
  const renderPreview = (text: string) => renderInstagramAutomationMessage(text, {
    fullName: exampleIdentity === "all" ? "Ana Lima" : null,
    username: exampleIdentity !== "none" ? "analima" : null,
    account: "minhaempresa",
    automation: name || "Nome da automação",
  });
  const [continuation, setContinuation] = useState(Boolean(saved?.continuation));
  const [preview, setPreview] = useState("");
  const [posts, setPosts] = useState<InstagramPostOption[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [postNotice, setPostNotice] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<"draft" | "publish" | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const funnels = [...new Map(stages.map(stage => [stage.funnel_id, stage.funnel])).entries()];
  const matchingStages = stages.filter(stage => stage.funnel_id === funnel);
  const validPreview = preview.trim() ? matchesInstagramKeyword(preview, keywords(words), match) : null;
  const readPosts = async () => {
    setLoadingPosts(true);
    setPostNotice("");
    try {
      const response = await fetch(instagramAutomationEndpoint, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message);
      setPosts(data.posts);
      if (!data.posts.length) setPostNotice("Nenhuma publicação foi encontrada. Você pode informar o ID da mídia.");
    } catch (error) {
      setPostNotice(error instanceof Error && error.message ? error.message : "Não foi possível listar as publicações.");
    } finally { setLoadingPosts(false); }
  };
  return <form className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(17rem,23rem)]" onSubmit={async event => {
    event.preventDefault();
    if (busy) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const publish = submitter instanceof HTMLButtonElement && submitter.value === "publish";
    const fields = new FormData(event.currentTarget);
    const result = instagramRuleSchema.safeParse({
      name: fields.get("name"), postId: scope === "post" ? post : null, match, keywords: keywords(words),
      repeat: fields.get("repeat"), privateText, publicText: publicText.trim() || null, funnelId: funnel, entryStageId: entry,
      fromStageId: fields.get("from") || null,
      continuation: continuation ? {
        keywords: keywords(String(fields.get("next-words") ?? "")),
        toStageId: fields.get("next-stage"), text: nextText.trim() || null,
      } : null,
    });
    if (!scope || !result.success) {
      setNotice("Revise a publicação, as palavras-chave, os textos e as etapas escolhidas.");
      return;
    }
    setBusy(publish ? "publish" : "draft");
    setNotice("");
    try {
      await instagramAction({ action: "save", id: rule?.id, rule: result.data, connection, publish });
      router.push(base);
      router.refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally { setBusy(null); }
  }}>
    <div className="grid min-w-0 gap-4">
      <Section title="Gatilho do comentário" icon={<MessageCircle size={17} aria-hidden />}>
        <label className="grid gap-1.5 text-sm font-medium">Nome da regra<Input name="name" value={name} onChange={event => setName(event.target.value)} placeholder="Interessados no lançamento" maxLength={120} required /></label>
        <label className="grid gap-1.5 text-sm font-medium">Publicação
          <select required value={scope} className={selectClass} onChange={event => setScope(event.target.value)}>
            <option value="">Escolha onde a regra será aplicada</option><option value="post">Um post ou Reel específico</option><option value="all">Todas as publicações da conta</option>
          </select>
        </label>
        {scope === "post" && <div className="grid gap-2">
          <div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" onClick={() => void readPosts()} disabled={loadingPosts}>{loadingPosts ? "Carregando…" : "Buscar publicações"}</Button>
            {postNotice && <span role="status" className="text-sm text-muted-foreground">{postNotice}</span>}</div>
          {posts.length > 0 && <label className="grid gap-1.5 text-sm font-medium">Publicações recentes
            <select className={selectClass} value={posts.some(item => item.id === post) ? post : ""} onChange={event => setPost(event.target.value)}>
              <option value="">Selecione uma publicação</option>
              {posts.map(item => <option key={item.id} value={item.id}>{item.caption || item.id}</option>)}
            </select>
          </label>}
          <label className="grid gap-1.5 text-sm font-medium">ID da mídia<Input value={post} onChange={event => setPost(event.target.value)} required inputMode="numeric" pattern="[0-9]{1,40}" /></label>
        </div>}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">Palavras-chave<Input value={words} onChange={event => setWords(event.target.value)} required placeholder="eu quero, tenho interesse" /></label>
          <label className="grid gap-1.5 text-sm font-medium">Correspondência<select value={match} onChange={event => setMatch(event.target.value as typeof match)} className={selectClass}><option value="exact">Frase exata</option><option value="phrase">Contém a frase inteira</option></select></label>
        </div>
        <label className="grid gap-1.5 text-sm font-medium">Repetição para a mesma pessoa
          <select name="repeat" className={selectClass} defaultValue={saved?.repeat ?? "once"}>
            <option value="once">Uma vez por automação</option><option value="day">Novo comentário após 24 horas</option>
            <option value="hour">Novo comentário após uma hora</option>
          </select>
        </label>
      </Section>
      <Section title="Mensagens" icon={<Send size={17} aria-hidden />}>
        <AutomationMessageField label="Primeira mensagem no Direct" value={privateText} onChange={setPrivateText}
          required placeholder="Oi, {{primeiro_nome}}! Aqui estão os detalhes que você pediu." />
        <AutomationMessageField label="Resposta pública" value={publicText} onChange={setPublicText}
          help="Opcional. Só será publicada após o envio do Direct." placeholder="Enviei os detalhes no Direct!" />
        <p className="text-xs text-muted-foreground">Quando quiser definir um texto alternativo, use <code>{"{{usuario|por aqui}}"}</code>.</p>
      </Section>
      <Section title="Funil de vendas e continuação" icon={<GitBranch size={17} aria-hidden />}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">Funil de vendas<select required className={selectClass} value={funnel} onChange={event => {setFunnel(event.target.value);setEntry("");}}><option value="">Selecione</option>{funnels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
          <label className="grid gap-1.5 text-sm font-medium">Etapa ao comentar<select required className={selectClass} value={entry} onChange={event => setEntry(event.target.value)}><option value="">Selecione</option>{matchingStages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label>
        </div>
        <label className="grid gap-1.5 text-sm font-medium">Mover negociações existentes a partir de<select name="from" className={selectClass} defaultValue={saved?.fromStageId ?? ""}>
          <option value="">Manter negociações existentes na etapa atual</option>
          {stages.map(stage => <option key={stage.id} value={stage.id}>{stage.funnel} · {stage.name}</option>)}
        </select></label>
        <label className="flex items-start gap-2 text-sm font-medium"><input type="checkbox" className="mt-1 accent-primary" checked={continuation} onChange={event => setContinuation(event.target.checked)} /> Continuar quando a pessoa responder no Direct</label>
        {continuation && <div className="grid gap-3 rounded-xl border bg-muted/40 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">Palavras-chave no Direct<Input name="next-words" defaultValue={saved?.continuation?.keywords.join(", ")} placeholder="sim, eu quero" required /></label>
            <label className="grid gap-1.5 text-sm font-medium">Mover da etapa de entrada para<select key={funnel + entry} name="next-stage" className={selectClass} defaultValue={saved?.continuation?.toStageId ?? ""} required><option value="">Selecione</option>{matchingStages.filter(stage => stage.id !== entry).map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select></label>
          </div>
          <AutomationMessageField label="Próxima mensagem no Direct" value={nextText} onChange={setNextText} placeholder="Opcional" />
        </div>}
      </Section>
    </div>
    <aside className="grid gap-4 xl:sticky xl:top-4">
      <Section title="Testar regra" icon={<Eye size={17} aria-hidden />}>
        <label className="grid gap-1.5 text-sm font-medium">Comentário de exemplo<Input value={preview} onChange={event => setPreview(event.target.value)} placeholder="Eu quero!" /></label>
        {validPreview !== null && <p role="status" className={validPreview ? "text-sm font-medium text-primary" : "text-sm text-muted-foreground"}>{validPreview ? "O comentário corresponde à regra." : "O comentário não corresponde à regra."}</p>}
        <label className="grid gap-1.5 text-sm font-medium">Dados do participante na prévia
          <select className={selectClass} value={exampleIdentity} onChange={event => setExampleIdentity(event.target.value)}>
            <option value="all">Nome e usuário</option><option value="username">Apenas usuário</option><option value="none">Sem dados de perfil</option>
          </select>
        </label>
        {privateText.trim() && <div className="rounded-xl bg-primary/10 p-3"><h3 className="text-xs font-semibold text-primary">Direct</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm">{renderPreview(privateText)}</p></div>}
        {publicText.trim() && <div className="rounded-xl bg-muted p-3"><h3 className="text-xs font-semibold">Resposta pública</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm">{renderPreview(publicText)}</p></div>}
        {continuation && nextText.trim() && <div className="rounded-xl bg-muted p-3"><h3 className="text-xs font-semibold">Continuação no Direct</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm">{renderPreview(nextText)}</p></div>}
      </Section>
    </aside>
    <div className="grid min-w-0 gap-2 xl:col-span-2">
      {notice && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text">{notice}</p>}
      <div className="flex items-stretch justify-end gap-2 rounded-2xl border bg-card p-2 sm:items-center sm:p-3">
        <Link className={buttonVariants({ variant: "outline", className: "h-auto min-h-9 px-2 text-xs sm:px-4 sm:text-sm" })} href={base}>Cancelar</Link>
        <Button type="submit" value="draft" variant="outline" className="h-auto min-h-9 whitespace-normal px-2 text-center text-xs sm:px-4 sm:text-sm"
          disabled={!ready || !!busy || !stages.length}>
          {busy === "draft" ? "Salvando…" : rule?.active_since ? "Salvar e pausar" : "Salvar rascunho"}
        </Button>
        <Button type="submit" value="publish" className="h-auto min-h-9 whitespace-normal px-2 text-center text-xs sm:px-4 sm:text-sm"
          disabled={!ready || !!busy || !stages.length}>
          <Send size={15} className="hidden shrink-0 sm:block" aria-hidden />
          {busy === "publish" ? "Publicando…" : rule?.active_since ? "Publicar alterações" : "Publicar automação"}
        </Button>
      </div>
    </div>
  </form>;
}
