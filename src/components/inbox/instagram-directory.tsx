"use client";

import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useEffect, useState } from "react";
import { ArrowUpRight, ChevronRight, ExternalLink, LockKeyhole, Search, Send } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ConversationDto } from "@/lib/types";
import { instagramHandle, instagramSearchKey, type CommentPerson, type DirectProfile } from "@/lib/instagram-directory";

async function directory<T>(body: object, signal?: AbortSignal): Promise<T> {
  const res = await fetch("/api/inbox/instagram-directory", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal,
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error?.message || "Não foi possível consultar o Instagram.");
  return data;
}

type Props = {
  conversations: ConversationDto[];
  comments: boolean;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  open: (id: string) => Promise<void>;
};
const statusText = { sent: "Resposta privada enviada", expired: "Prazo encerrado", unavailable: "Resposta privada indisponível" };
const date = new Intl.DateTimeFormat("pt-BR", { day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit" });

export function InstagramDirectory({ conversations, comments, busy, setBusy, open }: Props) {
  const [tab, setTab] = useState("Conversas");
  const [query, setQuery] = useState("");
  const [profiles, setProfiles] = useState<Record<string, DirectProfile>>({});
  const [cursor, setCursor] = useState<string>();
  const [next, setNext] = useState<string | null>(null);
  const [partial, setPartial] = useState(false);
  const [list, setList] = useState<CommentPerson[]>([]);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reply, setReply] = useState<CommentPerson>();
  const [text, setText] = useState("");
  const [notice, setNotice] = useState("");
  const [visible, setVisible] = useState(12);
  const direct = conversations.filter(c => c.channel === "instagram" && !c.group);
  const accounts = [...new Set(direct.flatMap(c => c.accountName ? [c.accountName] : []))];
  const [account, setAccount] = useState("");
  const handle = instagramHandle(query);
  const key = instagramSearchKey(query);
  const results = direct.flatMap(c => {
    if (account && c.accountName !== account) return [];
    const profile = profiles[c.id];
    const username = instagramHandle(profile?.username || c.instagramOrigin?.username || (c.contact.name.startsWith("@") ? c.contact.name : ""));
    const name = /^(Instagram ·|Contato de Instagram|@)/.test(c.contact.name) && profile?.name ? profile.name : c.contact.name;
    const words = [name, profile?.name, username].join(" ");
    return instagramSearchKey(words).includes(key) ? [{ c, username, name, photo: profile?.photo }] : [];
  });
  const commentSearch = tab === "Comentários" ? query.trim() : "";
  const hasDirect = direct.length > 0;
  useEffect(() => {
    if (tab === "Perfil externo" || (tab === "Conversas" && !hasDirect)) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError("");
    const timer = setTimeout(async () => {
      try {
        if (tab === "Conversas") {
          const data = await directory<{ profiles: DirectProfile[]; before: string | null; partial: boolean }>(
            { action: "profiles", before: cursor }, ctrl.signal);
          if (ctrl.signal.aborted) return;
          setProfiles(old => ({ ...old, ...Object.fromEntries(data.profiles.map(p => [p.id, p])) }));
          setNext(data.before);
          if (data.partial) setPartial(true);
        } else {
          const data = await directory<{ comments: CommentPerson[]; more: boolean }>(
            { action: "comments", search: commentSearch, offset }, ctrl.signal);
          if (ctrl.signal.aborted) return;
          setList(data.comments);
          setMore(data.more);
        }
      } catch (e) {
        if (!ctrl.signal.aborted) setError((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, commentSearch ? 300 : 0);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [tab, commentSearch, offset, cursor, hasDirect]);

  function reset() {
    setError(""); setNotice(""); setReply(undefined); setText(""); setVisible(12);
    setList([]); setMore(false); setOffset(0);
  }
  async function send() {
    if (!reply || busy || !text.trim()) return;
    setBusy(true);
    setError("");
    try {
      await directory({ action: "private", id: reply.id, text });
      setList(old => old.map(item => item.id === reply.id ? { ...item, status: "sent" } : item));
      setReply(undefined); setText(""); setNotice("Resposta privada enviada. A conversa aparecerá quando a pessoa responder.");
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  const tooLong = new TextEncoder().encode(text.trim()).length > 1000;
  return <div className="grid min-w-0 gap-3">
    <div className="relative">
      <Search className="absolute left-3 top-3 text-text-2" size={16} aria-hidden />
      <Input type="search" className="h-10 !pl-9" aria-label="Buscar no Instagram" disabled={busy || !!reply}
        placeholder={tab === "Perfil externo" ? "Digite o @usuário" : "Buscar por nome ou @usuário"}
        value={query} maxLength={100} onChange={e => { if (e.target.value.trim() !== query.trim()) reset(); setQuery(e.target.value); }} />
    </div>
    <div className="flex items-end border-b" role="group" aria-label="Buscar em">
      {["Conversas", ...(comments ? ["Comentários"] : []), "Perfil externo"].map(t =>
        <button type="button" key={t} disabled={busy} aria-pressed={t === tab}
          className="flex-1 border-b-2 border-transparent pb-2 text-xs font-semibold text-text-2 aria-pressed:border-brand aria-pressed:text-brand-text"
          onClick={() => { if (t !== tab) { reset(); setLoading(false); setTab(t); } }}>{t}</button>)}
    </div>
    {tab === "Conversas" && <>
      {accounts.length > 1 && <select aria-label="Conta do Instagram" className="h-9 rounded-lg border bg-card px-2" value={account}
        onChange={e => setAccount(e.target.value)}><option value="">Todas as contas</option>{accounts.map(a => <option key={a}>{a}</option>)}</select>}
      <div className="grid max-h-72 divide-y overflow-auto">
        {results.slice(0,visible).map(({c,name,username,photo}) => {
          const canReply = c.windowOpen || c.humanWindow?.open;
          return <button type="button" key={c.id} disabled={busy} onClick={() => void open(c.id)}
            className="flex min-w-0 items-center gap-2.5 rounded-lg px-1 py-3 text-left hover:bg-subtle">
            <ContactAvatar name={name} seed={c.contact.id} src={photo}/>
            <span className="min-w-0 flex-1"><strong className="block truncate">{name}</strong>
              <span className="block truncate text-xs text-text-2">{username && name !== "@"+username ? "@"+username : "Instagram Direct"}</span></span>
            <span className={canReply ? "rounded-md bg-brand-tint px-2 py-1 text-xs text-brand-text" : "text-xs text-text-2"}>
              {canReply ? "Responder" : "Ver histórico"}</span><ChevronRight size={15} aria-hidden/>
          </button>;
        })}
      </div>
      {!results.length && !loading && <p className="text-sm">Nenhuma conversa encontrada nessa busca.</p>}
      {visible < results.length && <Button size="sm" variant="outline" onClick={() => setVisible(v => v+12)}>Ver mais conversas</Button>}
      {next && !loading && <Button size="sm" variant="outline" onClick={() => setCursor(next)}>Consultar mais perfis do histórico</Button>}
      {partial && <small>Alguns perfis estão sem @usuário. Tente o nome do contato.</small>}
    </>}
    {tab === "Comentários" && (reply ? <div className="grid gap-3">
      <div className="rounded-xl bg-subtle p-3"><strong>{reply.name || reply.username}</strong><p className="break-words">{reply.text}</p></div>
      <label className="grid gap-2 font-semibold">Resposta privada
        <textarea className="min-h-24 rounded-lg border bg-card p-3 font-normal" placeholder="Escreva sua mensagem…" value={text}
          disabled={busy} onChange={e => setText(e.target.value)}/></label>
      <p className="text-xs text-text-2">{tooLong ? "Encurte a mensagem para até 1.000 bytes." : "Você pode enviar uma resposta privada por comentário. Para continuar, aguarde o retorno da pessoa."}</p>
      <div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={() => {setReply(undefined); setText("");setError("");}}>Voltar</Button>
        <Button disabled={busy || !text.trim() || tooLong} onClick={() => void send()}><Send size={15}/>Enviar no Direct</Button></div>
    </div> : <>
      {!loading && !error && !list.length && <p>Nenhum comentário sincronizado para essa busca.</p>}
      <div className="grid max-h-80 gap-2 overflow-auto">
        {list.map(item => <article key={item.id} className="flex min-w-0 items-start gap-3 rounded-xl border p-3">
          <ContactAvatar name={item.name || item.username || "Instagram"} seed={item.username || item.id} src={item.photo}/>
          <div className="min-w-0 flex-1"><strong className="block truncate">{item.name || "Pessoa no Instagram"}</strong>
            <p className="truncate text-xs text-text-2">{item.username && "@"+item.username.replace(/^@/,"")+" · "}{date.format(new Date(item.at))}</p>
            <p className="my-2 break-words">{item.text}</p>
            {item.status === "available" ? <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text"
              onClick={() => {setReply(item);setNotice("");}}><Send size={13}/>Responder no privado</button>
              : <small className="text-text-2">{statusText[item.status]}</small>}
          </div>
        </article>)}
      </div>
      {(more || offset > 0) && <div className="flex justify-between">
        <PageControls page={offset / 10 + 1}
          previous={<Button size="sm" variant="outline" disabled={!offset || loading} onClick={() => setOffset(offset-10)}><PageLeft aria-hidden/><span>Anterior</span></Button>}
          next={<Button size="sm" variant="outline" disabled={!more || loading} onClick={() => setOffset(offset+10)}><span>Próxima</span><PageRight aria-hidden/></Button>} />
      </div>}
    </>)}
    {loading && <p className="text-xs text-text-2" role="status">Consultando o Instagram…</p>}
    {notice && <p role="status" className="text-brand-text">{notice}</p>}
    {error && <p role="alert" className="text-danger-text">{error}</p>}
    {!reply && (tab === "Perfil externo" || (handle && !loading && !(tab === "Conversas" ? results.length : list.length))) &&
      <div className="grid gap-3 rounded-xl border bg-subtle p-4">
        <strong className="flex items-center gap-2 break-all"><ExternalLink size={16}/>{handle ? "@"+handle : "Abrir perfil no Instagram"}</strong>
        <p className="text-xs leading-relaxed text-text-2">{handle ? "Confira o perfil no Instagram e use a opção Mensagem, se estiver disponível. Nenhuma mensagem será enviada pelo CRM." : "Informe o usuário completo, sem espaços, para abrir o perfil em outra guia."}</p>
        {handle && <a className={buttonVariants()} href={"https://www.instagram.com/"+encodeURIComponent(handle)+"/"} target="_blank" rel="noopener noreferrer">
          Abrir no Instagram <ArrowUpRight size={16}/></a>}
      </div>}
    {tab === "Conversas" && <p className="flex items-start gap-2 rounded-xl bg-subtle p-3 text-xs leading-relaxed text-text-2">
      <LockKeyhole size={15} className="mt-0.5 shrink-0"/>Para iniciar um Direct pelo CRM, a pessoa precisa ter enviado uma mensagem à sua conta.</p>}
  </div>;
}
