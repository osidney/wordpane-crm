"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Eye, GitBranch, MessageCircle, Send } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { instagramRuleSchema, matchesInstagramKeyword, type InstagramRuleSettings } from "@/lib/instagram-automations";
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

export function InstagramAutomationBuilder({ base, rule, stages, connection }: {
  base: string; rule?: InstagramRule; stages: InstagramStage[]; connection: string;
}) {
  const router = useRouter();
  const saved = rule?.settings;
  const [post, setPost] = useState(saved?.postId ?? "");
  const [scope, setScope] = useState(saved?.postId ? "post" : "");
  const [funnel, setFunnel] = useState(saved?.funnelId ?? "");
  const [entry, setEntry] = useState(saved?.entryStageId ?? "");
  const [match, setMatch] = useState<InstagramRuleSettings["match"]>(saved?.match ?? "exact");
  const [words, setWords] = useState(saved?.keywords.join(", ") ?? "");
  const [privateText, setPrivateText] = useState(saved?.privateText ?? "");
  const [publicText, setPublicText] = useState(saved?.publicText ?? "");
  const [continuation, setContinuation] = useState(Boolean(saved?.continuation));
  const [preview, setPreview] = useState("");
  const [posts, setPosts] = useState<InstagramPostOption[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [postNotice, setPostNotice] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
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
    const fields = new FormData(event.currentTarget);
    const result = instagramRuleSchema.safeParse({
      name: fields.get("name"), postId: scope === "post" ? post : null, match, keywords: keywords(words),
      privateText, publicText: publicText.trim() || null, funnelId: funnel, entryStageId: entry,
      fromStageId: fields.get("from") || null,
      continuation: continuation ? {
        keywords: keywords(String(fields.get("next-words") ?? "")),
        toStageId: fields.get("next-stage"), text: String(fields.get("next-text") ?? "").trim() || null,
      } : null,
    });
    if (!scope || !result.success) {
      setNotice("Revise a publicação, as palavras-chave, os textos e as etapas escolhidas.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      await instagramAction({ action: "save", id: rule?.id, rule: result.data, connection });
      router.push(base);
      router.refresh();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally { setBusy(false); }
  }}>
    <div className="grid min-w-0 gap-4">
      <Section title="Gatilho do comentário" icon={<MessageCircle size={17} aria-hidden />}>
        <label className="grid gap-1.5 text-sm font-medium">Nome da regra<Input name="name" defaultValue={saved?.name} placeholder="Interessados no lançamento" maxLength={120} required /></label>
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
      </Section>
      <Section title="Mensagens" icon={<Send size={17} aria-hidden />}>
        <label className="grid gap-1.5 text-sm font-medium">Primeira mensagem no Direct<textarea className={textClass} value={privateText} onChange={event => setPrivateText(event.target.value)} maxLength={1000} required placeholder="Oi! Aqui estão os detalhes que você pediu." /></label>
        <label className="grid gap-1.5 text-sm font-medium">Resposta pública <span className="text-xs font-normal text-muted-foreground">Opcional. Só será publicada após o envio do Direct.</span><textarea className={textClass} value={publicText} onChange={event => setPublicText(event.target.value)} maxLength={1000} placeholder="Enviei os detalhes no Direct!" /></label>
      </Section>
      <Section title="Funil e continuação" icon={<GitBranch size={17} aria-hidden />}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-medium">Funil<select required className={selectClass} value={funnel} onChange={event => {setFunnel(event.target.value);setEntry("");}}><option value="">Selecione</option>{funnels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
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
          <label className="grid gap-1.5 text-sm font-medium">Próxima mensagem no Direct<textarea name="next-text" maxLength={1000} defaultValue={saved?.continuation?.text ?? ""} placeholder="Opcional" className={textClass} /></label>
        </div>}
      </Section>
    </div>
    <aside className="grid gap-4 xl:sticky xl:top-4">
      <Section title="Testar regra" icon={<Eye size={17} aria-hidden />}>
        <label className="grid gap-1.5 text-sm font-medium">Comentário de exemplo<Input value={preview} onChange={event => setPreview(event.target.value)} placeholder="Eu quero!" /></label>
        {validPreview !== null && <p role="status" className={validPreview ? "text-sm font-medium text-primary" : "text-sm text-muted-foreground"}>{validPreview ? "O comentário corresponde à regra." : "O comentário não corresponde à regra."}</p>}
        {privateText.trim() && <div className="rounded-xl bg-primary/10 p-3"><h3 className="text-xs font-semibold text-primary">Direct</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm">{privateText}</p></div>}
        {publicText.trim() && <div className="rounded-xl bg-muted p-3"><h3 className="text-xs font-semibold">Resposta pública</h3><p className="mt-1 whitespace-pre-wrap break-words text-sm">{publicText}</p></div>}
      </Section>
      <div className="flex flex-wrap justify-end gap-2">
        <Link className={buttonVariants({ variant: "outline" })} href={base}>Cancelar</Link>
        <Button disabled={busy || !stages.length}>{busy ? "Salvando…" : "Salvar rascunho"}<ArrowRight size={15} aria-hidden /></Button>
      </div>
      {notice && <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text">{notice}</p>}
    </aside>
  </form>;
}
