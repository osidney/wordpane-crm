"use client";

import { mediaRequest } from "@/lib/instagram-media-request";
import { Instagram } from "@/components/channel-icons";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, ArrowUpRight, Film, ImageIcon, RefreshCw } from "lucide-react";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import type { InstagramPostOption } from "@/server/instagram/send";
import { Button, buttonVariants } from "@/components/ui/button";
import type { FormEvent } from "react";
import { instagramAction, instagramAutomationEndpoint } from "./actions";

type Page = { posts: (InstagramPostOption & {commentCount?:number})[]; next: string | null };
type Selection = { id: string; story: boolean };

const Media = createContext<InstagramPostOption[]>([]);
export function PostLink({id}:{id:string}){
  const post=useContext(Media).find(p=>p.id===id);
  return <Link className="inline-flex min-w-0 max-w-full items-center gap-2 text-xs font-semibold text-brand-text hover:underline" href={instagramWorkspaceHref+"?guia=comentarios&post="+encodeURIComponent(id)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    {post?.thumbnail?<img src={post.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-8 shrink-0 rounded-lg object-cover"/>:<ImageIcon size={16}/>}
    <span className="max-w-48 truncate">{post?.caption||"Ver publicação"}</span><ArrowUpRight size={14}/>
  </Link>
}
export function InstagramMediaLibrary({ selected, story, connected, children }: {
  selected: string; story: boolean; connected: boolean; children: React.ReactNode;
}) {
  const scope = story ? "stories" : "publicacoes";
  const [data, setData] = useState<{ scope: string; page: Page }>();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const page = data?.scope === scope ? data.page : undefined;
  const listed = page?.posts.find(post => post.id === selected);
  const [preview, setPreview] = useState<InstagramPostOption | null>(null);
  const chosen = !story && preview?.id === selected ? preview : listed;
  const hasFullPreview = !!listed && (!!listed.video || listed.kind === "post" && !!listed.thumbnail);
  useEffect(() => {
    if (!selected || story || !connected || hasFullPreview) return;
    const controller = new AbortController();
    void mediaRequest<{ post?: InstagramPostOption }>(instagramAutomationEndpoint + "?" + new URLSearchParams({ post: selected }), controller.signal)
      .then((data: { post?: InstagramPostOption } | null) => {
        if (!controller.signal.aborted && data?.post) setPreview(data.post);
      })
      .catch(() => { /* A galeria continua disponível sem a prévia detalhada. */ });
    return () => controller.abort();
  }, [selected, story, connected, hasFullPreview]);

  async function request(signal?: AbortSignal, cursor?: string) {
    const query = new URLSearchParams({ tipo: scope, contagens:"1" });
    if (cursor) query.set("cursor", cursor);
    const body = await mediaRequest<Page>(instagramAutomationEndpoint + "?" + query, signal);
    if (!Array.isArray(body?.posts)) throw new Error("Resposta de mídia inválida. Tente novamente.");
    return body;
  }

  useEffect(() => {
    if (!connected) return;
    const controller = new AbortController();
    setNotice("");
    void request(controller.signal).then(result => {
      if (!controller.signal.aborted) setData({ scope, page: result });
    }).catch(error => {
      if (!controller.signal.aborted) setNotice(error instanceof Error ? error.message : "Mídia indisponível.");
    });
    return () => controller.abort();
    // O escopo e a revisão determinam a consulta inicial.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, connected, revision]);

  function href({ id, story }: Selection) {
    return instagramWorkspaceHref + "?" + new URLSearchParams({ guia: "comentarios", ...(story ? { midia: "stories" } : {}), ...(id ? { post: id } : {}) });
  }

  return <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)]">
    <aside className="min-w-0 overflow-hidden rounded-2xl border bg-card">
      <header className="flex items-center justify-between gap-2 border-b bg-card px-4 py-3">
        <h2 className="flex items-center gap-2 font-bold"><ImageIcon className="size-9 shrink-0 rounded-xl bg-brand-tint p-2 text-brand-text"/>Publicações</h2>
        <Button size="icon" variant="ghost" type="button" title="Atualizar mídia" aria-label="Atualizar mídia" disabled={!connected}
          onClick={() => { setData(undefined); setRevision(value => value + 1); }}><RefreshCw size={16} aria-hidden /></Button>
      </header>
      <nav className="flex flex-wrap gap-1 border-b px-3 py-2" aria-label="Tipo de mídia">
        <Link href={href({ id: "", story: false })} aria-current={story ? undefined : "page"} className={buttonVariants({ size: "sm", variant: story ? "ghost" : "outline" })}>Posts e Reels</Link>
        <Link href={href({ id: "", story: true })} aria-current={story ? "page" : undefined} className={buttonVariants({ size: "sm", variant: story ? "outline" : "ghost" })}>Stories</Link>
      </nav>
      {!story && <Link href={href({ id: "", story: false })} aria-current={!selected ? "page" : undefined}
        className="block border-b px-4 py-3 text-sm font-medium text-primary hover:bg-primary/5">Todos os comentários</Link>}
      {page?.posts.length ? <ul className="grid max-h-40 grid-cols-3 lg:max-h-[39rem] gap-2.5 overflow-y-auto bg-muted/35 p-2.5 sm:grid-cols-3 lg:grid-cols-2">
        {page.posts.map(post => <li key={post.id} className="min-w-0">
          <Link href={href({ id: post.id, story })} aria-current={selected === post.id ? "page" : undefined}
            className={`group block h-full rounded-xl border bg-card p-1.5 text-sm focus-visible:outline focus-visible:outline-primary ${selected === post.id ? "border-brand bg-brand-tint shadow-sm" : "border-transparent hover:border-border"}`}>
            <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground">
              {post.thumbnail
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={post.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" className="absolute inset-0 size-full object-cover" />
                : post.video || post.kind === "reel" ? <Film size={24} aria-hidden /> : <ImageIcon size={24} aria-hidden />}
              {post.commentCount!==undefined && <span title="Comentários no CRM" className="absolute bottom-1.5 left-1.5 flex items-center gap-1 rounded-md bg-black/75 px-1.5 py-1 text-xs font-semibold text-white"><MessageCircle size={12}/>{post.commentCount}</span>}
              {post.thumbnail && (post.video || post.kind === "reel") && <span className="absolute bottom-1.5 right-1.5 grid size-6 place-items-center rounded-md bg-black/65 text-white">
                <Film size={13} aria-label="Vídeo" />
              </span>}
            </div>
            <p className="mt-1.5 truncate px-0.5 text-xs font-medium" title={post.caption || undefined}>{post.caption || (post.kind === "reel" ? "Reel" : post.kind === "story" ? "Story" : "Publicação")}</p>
            {post.publishedAt && Number.isFinite(Date.parse(post.publishedAt)) && <span className="text-xs text-muted-foreground">{new Date(post.publishedAt).toLocaleDateString("pt-BR",{day:"numeric",month:"short",timeZone:"America/Sao_Paulo"})}</span>}
          </Link>
        </li>)}
      </ul> : <p className="p-4 text-sm text-muted-foreground">{!connected ? "Conecte uma conta para ver as publicações."
        : !notice && (page ? story ? "Nenhum Story ativo." : "Nenhuma publicação disponível." : "Carregando mídia…")}</p>}
      {notice && connected && <div role="alert" className="grid gap-2 border-t p-3 text-sm text-destructive">{notice}
        <Button type="button" variant="outline" size="sm" onClick={() => setRevision(v => v + 1)}>Tentar novamente</Button>
      </div>}
      {page?.next && <div className="border-t p-3"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={async () => {
        const cursor = page.next;
        if (!cursor) return;
        setBusy(true);
        setNotice("");
        try {
          const next = await request(undefined, cursor);
          setData(current => current?.scope === scope ? { scope, page: {
            posts: [...new Map([...current.page.posts, ...next.posts].map(post => [post.id, post])).values()], next: next.next,
          } } : current);
        } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível carregar mais publicações."); }
        finally { setBusy(false); }
      }}>{busy ? "Carregando…" : "Carregar mais mídias"}</Button></div>}
    </aside>
    <div className="grid min-w-0 gap-4">
      {chosen && <section className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-[minmax(120px,190px)_minmax(0,1fr)]" aria-label="Publicação selecionada">
        {chosen.video ? <video controls preload="none" src={chosen.video} poster={chosen.thumbnail ?? undefined} aria-label="Vídeo da publicação"
          className="max-h-56 w-full rounded-xl bg-muted" />
          // eslint-disable-next-line @next/next/no-img-element
          : chosen.thumbnail ? <img src={chosen.thumbnail} alt="Mídia da publicação" referrerPolicy="no-referrer" className="max-h-48 w-full rounded-xl object-contain bg-muted" />
          : <div className="grid h-24 place-items-center rounded-xl bg-muted"><Instagram size={22} aria-hidden /></div>}
        <div className="grid min-w-0 content-center gap-2">
          <p className="text-xs font-medium text-brand-text">{chosen.kind === "reel" ? "Reel" : story ? "Story" : "Publicação"}</p>
          {chosen.caption && <p className="line-clamp-4 break-words text-sm font-semibold leading-relaxed">{chosen.caption}</p>}
          {chosen.url && <a href={chosen.url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-primary hover:underline">
            Abrir no Instagram <ArrowUpRight size={15} aria-hidden />
          </a>}
        </div>
      </section>}
      <Media.Provider value={page?.posts??[]}>{children}</Media.Provider>
    </div>
  </div>;
}

export function InstagramImportComments({ post }: { post: string }) {
  const router = useRouter();
  const [next, setNext] = useState<string>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function load(cursor?: string) {
    setBusy(true);
    setStatus("");
    try {
      const result = await instagramAction({ action: "import", post, cursor });
      setNext(result.next ?? undefined);
      setStatus("Comentários atualizados.");
      router.refresh();
    } catch (error) { setStatus(error instanceof Error ? error.message : "Comentários indisponíveis."); }
    finally { setBusy(false); }
  }

  useEffect(() => { void load(); }, [post]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="flex flex-wrap items-center gap-2">
    <Button size="sm" variant="outline" type="button" disabled={busy} onClick={() => void load()}>
      <RefreshCw size={14} aria-hidden /> {busy ? "Buscando comentários…" : "Atualizar comentários"}
    </Button>
    {next && <Button size="sm" variant="ghost" type="button" disabled={busy} onClick={() => void load(next)}>Importar anteriores</Button>}
    {status && <p role="status" className="text-xs text-muted-foreground">{status}</p>}
  </div>;
}

export function InstagramPublicationControls({ post, mode, guidance, story }: {
  post: string; mode: "manual" | "review" | "automatic"; guidance: string; story?: boolean;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await instagramAction({ action: "policy", post, mode: fields.get("mode"), guidance: fields.get("guidance") });
      setStatus("Atendimento configurado.");
    } catch (error) { setStatus(error instanceof Error ? error.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  }

  return <details className="rounded-2xl border bg-card px-4 py-3">
    <summary className="cursor-pointer text-sm font-semibold">{post === "mentions" ? "Atendimento de menções" : "Atendimento desta publicação"}</summary>
    <form onSubmit={save} className="mt-3 grid gap-2">
      <label className="grid gap-1 text-sm">Modo de resposta
        <select name="mode" defaultValue={mode} className="rounded-lg border bg-background px-2.5 py-2">
          <option value="manual">Humano</option><option value="review">IA prepara, humano revisa</option>
          <option value="automatic">IA responde automaticamente</option>
        </select>
      </label>
      <label className="grid gap-1 text-sm">Orientações para a IA
        <textarea name="guidance" defaultValue={guidance} maxLength={1600} rows={2} className="rounded-lg border bg-background px-2.5 py-2"
          placeholder="Informe o contexto da publicação e o que a IA pode responder." />
      </label>
      <p className="text-xs text-muted-foreground">{post === "mentions" ? "Aplica-se a novos Directs identificados como menções em Stories." : story ? "Aplica-se a novos Directs identificados como respostas a este Story."
        : "A resposta automática cobre novos comentários sem campanha. A equipe pode responder os que ficarem pendentes."}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy}>{busy ? "Salvando…" : "Salvar configuração"}</Button>
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
      </div>
    </form>
  </details>;
}

