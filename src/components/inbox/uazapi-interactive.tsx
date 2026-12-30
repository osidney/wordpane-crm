"use client";
import { chatTool } from "./chat-layout";
import { useRef, useState } from "react";
import { ConversationDialog } from "./conversation-dialog";
import { PopupChoice } from "./popup-choice";
import { MousePointerClick, GalleryHorizontalEnd, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Input } from "@/components/ui/input";
import { blankButton, blankCard, InteractiveFields, type ButtonData, type Card } from "./interactive-fields";
import {
  interactiveSchema,
  type UazInteractive,
} from "@/lib/uazapi-interactive";

type Template = { id: string; name: string; content: UazInteractive };
const templatesUrl = "/api/uazapi/templates";

const selectClass = "rounded-md border border-border bg-background px-2 py-2 text-sm";

export function UazapiInteractive({
  conversationId,
  catalogAccounts,
  libraryOnly=false,
  preset,
  onSent,
}: {
  conversationId?: string;
  catalogAccounts?: {id:string;name:string}[];
  libraryOnly?:boolean;
  preset?: Extract<UazInteractive, { type: "buttons" }>;
  onSent: () => void;
}) {
  const [catalogAccount,setCatalogAccount] = useState("");
  const dialog = useRef<HTMLDialogElement>(null),
    lock = useRef(false);
  const [type, setType] = useState<"buttons" | "carousel">("buttons"),
    [text, setText] = useState("");
  const [buttons, setButtons] = useState<ButtonData[]>([blankButton()]);
  const [cards, setCards] = useState<Card[]>([blankCard(), blankCard()]);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [selected, select] = useState("");
  const [templateToDelete, setTemplateToDelete] = useState<Template | null>(null);
  const selectedTemplate = templates.find((template) => template.id === selected);
  const [name, setName] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const draft = type === "buttons" ? {type, text, buttons} : {type, text, cards};

  async function open() {
    dialog.current?.showModal();
    if (preset) {
      setError("");
      setType(preset.type);
      setText(preset.text);
      setButtons(preset.buttons);
      return;
    }
    setLoading(true);
    setNotice("");
    setError("");
    try {
      const res = await fetch(templatesUrl, {cache: "no-store"});
      if (!res.ok) throw Error();
      setTemplates((await res.json()).templates);
    } catch {
      setError("Não foi possível carregar os modelos.");
    } finally { setLoading(false); }
  }
  function loadTemplate(id: string) {
    select(id);
    setError("");
    setNotice("");
    const template = templates.find(t => t.id === id);
    if (!template) return;
    const content = template.content;
    setType(content.type);
    setText(content.text);
    setName("");
    if (content.type === "buttons") setButtons(content.buttons);
    else setCards(content.cards);
  }
  async function storeTemplate(remove?: Template) {
    if (lock.current) return;
    const content = interactiveSchema.safeParse(draft);
    if (!remove && (!name.trim() || !content.success)) {
      setError("Informe um nome e complete a mensagem, os botões e os cartões do modelo.");
      return;
    }
    lock.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const res = await fetch(templatesUrl, {
        method: remove ? "DELETE" : "POST", headers: {"Content-Type":"application/json"},
        body: JSON.stringify(remove ? {id: remove.id} : {name: name.trim(), content: content.data}),
      });
      if (!res.ok) throw Error((await res.json()).error?.message || "Falha ao atualizar a biblioteca.");
      if (remove) {
        setTemplates((previous) => previous.filter((template) => template.id !== remove.id));
        select("");
        setTemplateToDelete(null);
      } else {
        const saved: Template = (await res.json()).template;
        setTemplates(prev => [...prev, saved].sort((a,b) => a.name.localeCompare(b.name, "pt-BR")));
        select(saved.id); setName("");
      }
      if(libraryOnly)onSent();
      setNotice(remove ? "Modelo excluído." : "Modelo salvo para a equipe.");
    } catch (e) { setError(e instanceof Error ? e.message : "Falha ao atualizar a biblioteca."); }
    finally { lock.current = false; setBusy(false); }
  }
  async function send() {
    if (lock.current || libraryOnly || !conversationId) return;
    const data = interactiveSchema.safeParse(
      type === "buttons" ? { type, text, buttons } : { type, text, cards },
    );
    if (!data.success) {
      setError("Revise os rótulos, valores e links de cada botão e cartão.");
      return;
    }
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
        `/api/conversations/${conversationId}/messages/interactive`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data.data),
        },
      );
      if (!r.ok) {
        const d = await r.json();
        throw new Error(d.error?.message ?? "Falha no envio.");
      }
      dialog.current?.close();
      setText(""); select(""); setName(""); setNotice("");
      setButtons([blankButton()]);
      setCards([blankCard(), blankCard()]);
      onSent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha no envio.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {preset ? <Button type="button" variant="outline" size="sm" className="mb-2" aria-haspopup="dialog" onClick={() => void open()}>
        <MousePointerClick size={15} aria-hidden/>Revisar com botão no WhatsApp
      </Button> : <button
        type="button"
        title={libraryOnly?"Gerenciar modelos interativos":"Enviar botões ou carrossel"}
        aria-label={libraryOnly?"Gerenciar modelos interativos":"Enviar botões ou carrossel"}
        aria-haspopup="dialog"
        className={libraryOnly ? "inline-flex items-center rounded p-1.5 text-text-3 hover:bg-secondary hover:text-foreground" : chatTool}
        onClick={() => void open()}
      >
        {libraryOnly && <span className="mr-2">Gerenciar modelos interativos</span>}<GalleryHorizontalEnd className="block" size={18} strokeWidth={1.7} aria-hidden="true" />
      </button>}
      <ConversationDialog ref={dialog} title="Mensagem interativa" icon={GalleryHorizontalEnd} size="wide" closeDisabled={busy}
        onCancel={(event) => { if (busy && event.target === event.currentTarget) event.preventDefault(); }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="space-y-4 p-4 sm:p-5"
        >
          {!preset && <><label className="grid gap-1 text-sm">
            Modelos da equipe
            <select className={selectClass} disabled={loading || busy} value={selected} onChange={e => loadTemplate(e.target.value)}>
              <option value="">{loading ? "Carregando…" : "Selecionar modelo salvo"}</option>
              {templates.map(t => <option key={t.id} value={t.id}>{t.name} · {t.content.type === "buttons" ? "Botões" : "Carrossel"}</option>)}
            </select>
          </label>
          {selectedTemplate && (
            <Button type="button" variant="outline" size="sm" className="text-danger-text" disabled={busy || loading}
              onClick={() => {
                setError("");
                setTemplateToDelete(selectedTemplate);
              }}
            >
              <Trash2 size={15} aria-hidden /> Excluir modelo selecionado
            </Button>
          )}
          <PopupChoice label="Formato" disabled={busy} options={[{label:"Botões",icon:MousePointerClick},{label:"Carrossel",icon:GalleryHorizontalEnd}]} value={type==="buttons"?"Botões":"Carrossel"} onChange={label=>setType(label==="Botões"?"buttons":"carousel")} /></>}
          {type === "carousel" && catalogAccounts && catalogAccounts.length>0 && <label className="grid gap-1 text-sm">
            Conexão para consultar catálogo
            <select className={selectClass} value={catalogAccount} disabled={busy} onChange={event=>setCatalogAccount(event.target.value)}>
              <option value="">Selecionar conexão</option>
              {catalogAccounts.map(account=><option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </label>}
          <InteractiveFields draft={draft} catalogEndpoint={conversationId
            ? "/api/uazapi/catalog?"+new URLSearchParams({conversation:conversationId})
            : catalogAccount ? "/api/uazapi/catalog?"+new URLSearchParams({account:catalogAccount}) : undefined} onChange={next => {
            setText(next.text);
            if (next.type === "buttons") setButtons(next.buttons);
            else setCards(next.cards);
          }} disabled={busy}/>
          {!preset && <div className="space-y-2 rounded-xl border bg-subtle p-3">
            <label className="grid gap-1 text-sm">Nome do novo modelo
              <Input value={name} maxLength={80} onKeyDown={e => {
                if (e.key === "Enter") { e.preventDefault(); if (name.trim()) void storeTemplate(); }
              }} onChange={e => setName(e.target.value)} />
            </label>
            <Button type="button" variant="outline" disabled={busy || loading || !name.trim()} onClick={() => void storeTemplate()}>Salvar como modelo</Button>
          </div>}
          {notice && <p role="status" className="text-sm">{notice}</p>}
          {error && !templateToDelete && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div>
            {!libraryOnly && <Button disabled={busy} type="submit">
              Enviar mensagem
            </Button>}
          </div>
        </form>
        {templateToDelete && (
          <ConfirmActionDialog
            title="Excluir modelo interativo?"
            icon={Trash2}
            confirmLabel="Excluir modelo"
            pendingLabel="Excluindo…"
            busy={busy}
            error={error}
            onClose={() => {
              setTemplateToDelete(null);
              setError("");
            }}
            onConfirm={() => void storeTemplate(templateToDelete)}
          >
            <p>O modelo <strong className="break-words text-foreground">{templateToDelete.name}</strong> será removido da biblioteca da equipe.</p>
          </ConfirmActionDialog>
        )}
      </ConversationDialog>
    </>
  );
}
