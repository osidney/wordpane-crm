"use client";

/* eslint-disable @next/next/no-img-element -- a prévia precisa aceitar imagens HTTPS escolhidas na campanha sem proxy ou otimizador externo. */
import { useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  BookmarkPlus,
  Braces,
  ChartNoAxesCombined,
  ChevronRight,
  Coffee,
  Columns2,
  Copy,
  Eye,
  GripVertical,
  Heading,
  Image as ImageIcon,
  Layers,
  Mail,
  Minus,
  Monitor,
  MousePointer2,
  MoveVertical,
  PanelsTopLeft,
  Pencil,
  Plus,
  Redo2,
  Save,
  Send,
  Share2,
  ShoppingBag,
  Smartphone,
  Sunrise,
  TicketPercent,
  Trash2,
  Truck,
  Type,
  Undo2,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import {
  buttonTextColor,
  defaultEmailBlocks,
  emailCoverAlt,
  emailCoverUrl,
  emailTemplates,
  MAX_EMAIL_BLOCKS,
  personalize,
  validEmailUrl,
  validEmailImage,
  validateEmailContent,
  type EmailBlock,
  type EmailBlockType,
} from "@/lib/email-marketing/blocks";
import "./editor.css";

export type SavedEmailItem = { id: string; name: string; blocks: EmailBlock[]; kind: "block" | "template" };
type Library = {
  templates: SavedEmailItem[];
  onDelete?: (id: string) => void;
};
type EditorProps = Library & {
  name: string;
  subject: string;
  preheader: string;
  sender: string;
  blocks: EmailBlock[];
  onChange: (blocks: EmailBlock[]) => void;
  onSettings: () => void;
  onContinue: () => void;
  onTemplates: () => void;
  onSave?: (item: Omit<SavedEmailItem, "id">) => Promise<void>;
  onTest?: () => Promise<void>;
  dirty: boolean;
  onDraft: () => Promise<void>;
  variant?: number;
  onVariant?: (n: number) => void;
};

const blockTypes: Record<EmailBlockType, [string, LucideIcon]> = {
  title: ["Título", Heading],
  text: ["Texto", Type],
  image: ["Imagem", ImageIcon],
  button: ["Botão", MousePointer2],
  couple: ["Colunas", Columns2],
  offer: ["Cupom", TicketPercent],
  line: ["Divisor", Minus],
  space: ["Espaço", MoveVertical],
  social: ["Redes sociais", Share2],
  product: ["Produto", ShoppingBag],
  logo: ["Marca", Coffee],
};
const paletteTypes = Object.keys(blockTypes) as EmailBlockType[];
const colors = ["#104e3b", "#bf5328", "#2349a2", "#6447a4"];
const alignments = [
  ["left", "Esquerda", AlignLeft],
  ["center", "Centralizar", AlignCenter],
  ["right", "Direita", AlignRight],
] as const;

function IconAction({
  label,
  icon: Icon,
  onClick,
  disabled,
  active,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      className={active ? "iconBtn on" : "iconBtn"}
      disabled={disabled}
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
    >
      <Icon aria-hidden className="ic" size={16} />
    </button>
  );
}

function Viewport({ mobile, onChange }: { mobile: boolean; onChange: (value: boolean) => void }) {
  return (
    <div className="switches">
      <IconAction label="Computador" icon={Monitor} active={!mobile} onClick={() => onChange(false)} />
      <IconAction label="Celular" icon={Smartphone} active={mobile} onClick={() => onChange(true)} />
    </div>
  );
}

function Piece({
  block: b,
  preview = false,
  sender,
}: {
  block: EmailBlock;
  preview?: boolean;
  sender?: string;
}) {
  const fmt = (s: string) => (preview ? personalize(s, "Ana Martins", sender) : s);
  const text = "text" in b ? fmt(b.text) : "";
  const note = "note" in b ? fmt(b.note) : "";
  switch (b.type) {
    case "logo":
      return b.src && validEmailImage(b.src) ? (
        <span className="brandSerra">
          <img
            src={b.src}
            alt={text}
            width={168}
            style={{ maxWidth: "70%", height: "auto" }}
            referrerPolicy="no-referrer"
          />
        </span>
      ) : (
        <span className="brandSerra">
          <Sunrise size={23} />
          <strong>{text}</strong>
          {note && <span>{note}</span>}
        </span>
      );
    case "image":
      return (
        <span className="poster">
          <img
            src={b.src && validEmailImage(b.src) ? b.src : emailCoverUrl(b.theme)}
            alt={fmt(b.alt)}
            referrerPolicy="no-referrer"
          />
          {(text || note) && (
            <span className="posterTitle">
              <strong>{note}</strong>
              <span>{text}</span>
            </span>
          )}
        </span>
      );
    case "button":
      return (
        <span className="call" style={{ textAlign: b.align }}>
          <span style={{ background: b.color, color: buttonTextColor(b.color), borderRadius: b.radius }}>
            {text} <ArrowUpRight size={15} />
          </span>
        </span>
      );
    case "title":
    case "text":
      return (
        <span
          className={"copy-" + b.type}
          style={{
            textAlign: b.align,
            color: b.color,
            fontSize: `min(${b.size}px,${b.type === "title" ? 6.2 : 4.6}cqw)`,
          }}
        >
          {text}
        </span>
      );
    case "space":
      return <span style={{ display: "block", height: b.size }} />;
    case "line":
      return (
        <span style={{ display: "block", padding: "12px 7%" }}>
          <span style={{ display: "block", height: 1, background: b.color }} />
        </span>
      );
    case "couple":
      return (
        <span className="perks">
          <span>
            <Truck size={16} />
            {text}
          </span>
          <span>
            <Coffee size={16} />
            {note}
          </span>
        </span>
      );
    case "offer":
      return (
        <span className="perks">
          <strong>{text}</strong>
          <span>{note}</span>
        </span>
      );
    case "product":
      return (
        <span className="perks">
          <img
            src={b.src && validEmailImage(b.src) ? b.src : emailCoverUrl("Serra")}
            alt={fmt(b.alt ?? b.text)}
            referrerPolicy="no-referrer"
          />
          <span>
            <b>{text}</b>
            <br />
            {note}
          </span>
        </span>
      );
    case "social":
      return <span className="socialFooter">{text}</span>;
  }
}

function Footer({ sender }: { sender: string }) {
  return (
    <div className="legal">
      <b>{sender || "Remetente da campanha"}</b>
      <br />
      <u>Preferências</u> &nbsp; · &nbsp; <u>Cancelar inscrição</u>
    </div>
  );
}

export function EmailPreview({
  blocks,
  sender,
  mobile = false,
}: {
  blocks: EmailBlock[];
  sender: string;
  mobile?: boolean;
}) {
  return (
    <div className={mobile ? "edMail mobile" : "edMail"}>
      {blocks.map((b, index) => (
        <Piece key={index} block={b} preview sender={sender} />
      ))}
      <Footer sender={sender} />
    </div>
  );
}

type Template = { blocks: EmailBlock[]; name: string; kind: string; id?: string; color?: string };

function DeleteItem({
  item,
  onDelete,
  close,
}: {
  item: SavedEmailItem;
  onDelete: (id: string) => void;
  close: () => void;
}) {
  const label = item.kind === "block" ? "bloco" : "modelo";
  return (
    <CrmDialog
      icon={Trash2}
      title={`Excluir ${label}?`}
      onClose={close}
      confirmation="danger"
      subject={item.name}
      footer={
        <>
          <button type="button" className="act" onClick={close}>
            Cancelar
          </button>
          <button
            type="button"
            className="act"
            onClick={() => {
              onDelete(item.id);
              close();
            }}
          >
            Excluir {label}
          </button>
        </>
      }
    >
      O conteúdo das campanhas já criadas será preservado.
    </CrmDialog>
  );
}

export function EmailTemplates({
  templates,
  onUse,
  onEditor,
  onDelete,
}: Library & { onUse?: (blocks: EmailBlock[]) => void; onEditor?: () => void }) {
  const mine = templates.filter((t) => t.kind === "template");
  const [onlySaved, setOnlySaved] = useState(false);
  const [preview, setPreview] = useState<Template>();
  const [remove, setRemove] = useState<SavedEmailItem>();
  const options: Template[] = onlySaved ? mine : [...mine, ...emailTemplates];
  const applyTemplate = (t: Template) => {
    setPreview(undefined);
    onUse?.(t.blocks.map((b) => ({ ...b })));
  };
  return (
    <div className="stack studioTemplates">
      <div className="between wrap">
        <h2>Biblioteca de modelos</h2>
        <div className="switches">
          <button type="button" aria-pressed={!onlySaved} onClick={() => setOnlySaved(false)}>
            Todos · {mine.length + emailTemplates.length}
          </button>
          <button type="button" aria-pressed={onlySaved} onClick={() => setOnlySaved(true)}>
            Meus modelos · {mine.length}
          </button>
        </div>
      </div>
      <div className="tplgrid">
        {options.map((t) => (
          <section className="panel tpltile" key={t.id || t.name}>
            <button
              type="button"
              className="tplart"
              aria-label={`Ver modelo ${t.name}`}
              onClick={() => setPreview(t)}
              style={{ "--tp": t.color || "#d7eae6" } as CSSProperties}
            >
              <span className="tplpaper">
                {t.blocks.slice(0, 8).map((b, index) => (
                  <Piece key={index} block={b} preview />
                ))}
              </span>
            </button>
            <div className="between tplLabel">
              <div>
                <div className="sub">{t.id ? "Meu modelo" : t.kind}</div>
                <h3>{t.name}</h3>
              </div>
              <div className="row">
                {onDelete && t.id && (
                  <IconAction
                    icon={Trash2}
                    label={`Excluir modelo ${t.name}`}
                    onClick={() => setRemove(mine.find((m) => m.id === t.id))}
                  />
                )}
                {onUse && (
                  <button type="button" className="act small" onClick={() => applyTemplate(t)}>
                    <ArrowRight size={15} /> Usar modelo
                  </button>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>
      {!options.length && (
        <div className="panel pad stack">
          {onEditor ? "Salve um modelo no editor para usá-lo novamente." : "Nenhum modelo salvo."}
          {onEditor && (
            <div>
              <button type="button" className="act green" onClick={onEditor}>
                <Pencil size={15} />
                Abrir editor
              </button>
            </div>
          )}
        </div>
      )}
      {preview && (
        <CrmDialog
          title={preview.name}
          icon={Eye}
          onClose={() => setPreview(undefined)}
          wide
          footer={
            onUse && (
              <button type="button" className="act green" onClick={() => applyTemplate(preview)}>
                Usar modelo <ArrowRight size={15} />
              </button>
            )
          }
        >
          <EmailPreview blocks={preview.blocks} sender="Nome do remetente" />
        </CrmDialog>
      )}
      {remove && onDelete && (
        <DeleteItem item={remove} onDelete={onDelete} close={() => setRemove(undefined)} />
      )}
    </div>
  );
}

function UploadImage({ apply }: { apply: (src: string) => void }) {
  const [show, setShow] = useState(false);
  const [error, message] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button
        type="button"
        className="act small"
        onClick={() => {
          message("");
          setShow(true);
        }}
      >
        <Upload size={15} />
        Enviar imagem
      </button>
      {show && (
        <CrmDialog icon={ImageIcon} title="Enviar imagem" busy={busy} onClose={() => setShow(false)}>
          <form
            className="stack"
            onSubmit={async (event) => {
              event.preventDefault();
              const file = new FormData(event.currentTarget).get("art");
              if (!(file instanceof File) || !file.size || file.size > 5 * 1024 * 1024) {
                message("Selecione uma imagem de até 5 MB.");
                return;
              }
              setBusy(true);
              message("");
              try {
                const response = await fetch("/api/email-marketing/assets", { method: "PUT", body: file });
                const data = await response.json();
                if (!response.ok || typeof data?.src !== "string" || !validEmailImage(data.src)) {
                  message(data?.error?.message || "Não foi possível enviar esta imagem.");
                  return;
                }
                apply(data.src);
                setShow(false);
              } catch {
                message("Não foi possível enviar esta imagem. Tente novamente.");
              } finally {
                setBusy(false);
              }
            }}
          >
            <label className="field">
              Arquivo JPEG, PNG ou WebP · até 5 MB
              <input
                type="file"
                required
                disabled={busy}
                accept="image/jpeg,image/png,image/webp"
                name="art"
              />
            </label>
            <p className="sub">
              Escolha uma arte para divulgação. Qualquer pessoa com o link poderá visualizar a imagem.
            </p>
            {error && (
              <p role="alert" className="edError">
                {error}
              </p>
            )}
            <div>
              <button type="submit" className="act green" disabled={busy}>
                {busy ? "Enviando…" : "Usar imagem"}
              </button>
            </div>
          </form>
        </CrmDialog>
      )}
    </>
  );
}

function Properties({
  block: b,
  update,
  onDelete,
  onSave,
  busy,
}: {
  block?: EmailBlock;
  update: (value: EmailBlock, group?: string) => void;
  onDelete: () => void;
  onSave?: () => void;
  busy: boolean;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  if (!b) return <div className="pad muted">Insira um bloco para começar.</div>;
  const [label, Icon] = blockTypes[b.type];
  function variable(marker: string) {
    const node = area.current;
    if (!node || !b || !("text" in b)) return;
    const start = node.selectionStart;
    const text = b.text.slice(0, start) + marker + b.text.slice(node.selectionEnd);
    if (text.length > node.maxLength) return;
    update({ ...b, text });
    requestAnimationFrame(() => {
      node.focus();
      node.setSelectionRange(start + marker.length, start + marker.length);
    });
  }
  const color = "color" in b ? b.color : undefined;
  const num = b.type === "button" ? b.radius : "size" in b ? b.size : undefined;
  const url = (key: "src" | "href", title: string) => {
    const value = (key === "src" ? ("src" in b ? b.src : "") : "href" in b ? b.href : "") || "";
    const invalid = !!value && !(key === "src" ? validEmailImage(value) : validEmailUrl(value));
    return (
      <label className="field">
        {title}
        <input
          type="url"
          inputMode="url"
          placeholder="https://"
          value={value}
          maxLength={2048}
          aria-invalid={invalid}
          onChange={(e) => update({ ...b, [key]: e.target.value.trim() }, key)}
        />
        {invalid && <span className="edError">Use um endereço HTTPS válido.</span>}
      </label>
    );
  };
  const hasImage = b.type === "image" || b.type === "product";
  const hasLink = hasImage || b.type === "button" || b.type === "social";
  const textLabel =
    b.type === "logo" && b.src
      ? "Texto alternativo"
      : b.type === "button"
        ? "Texto do botão"
        : b.type === "image"
          ? "Título da capa"
          : b.type === "offer"
            ? "Código"
            : b.type === "couple"
              ? "Primeira coluna"
              : "Texto";
  return (
    <>
      <div className="propTop row">
        <span className="tagIcon">
          <Icon size={17} />
        </span>
        <h3 className="fill">{label}</h3>
        <IconAction label="Remover bloco" icon={Trash2} onClick={onDelete} />
      </div>
      <div className="propBody">
        {"text" in b && (
          <label className="field">
            {textLabel}
            {["title", "text", "image", "social"].includes(b.type) ? (
              <textarea
                ref={area}
                rows={b.type === "text" ? 5 : 2}
                maxLength={
                  b.type === "image" ? 52 : b.type === "title" ? 250 : b.type === "social" ? 240 : 4000
                }
                value={b.text}
                onChange={(e) => update({ ...b, text: e.target.value }, "text")}
              />
            ) : (
              <input
                maxLength={b.type === "couple" ? 240 : 100}
                value={b.text}
                onChange={(e) => update({ ...b, text: e.target.value }, "text")}
              />
            )}
          </label>
        )}
        {(b.type === "title" || b.type === "text") && (
          <div className="row wrap">
            {(
              [
                ["primeiro_nome", "Primeiro nome"],
                ["nome", "Nome completo"],
                ["empresa", "Remetente"],
              ] as const
            ).map(([key, label]) => (
              <button
                type="button"
                className="textAction"
                aria-label={`Inserir ${label.toLowerCase()}`}
                key={key}
                onClick={() => variable("{{" + key + "}}")}
              >
                <Braces size={15} />
                {label}
              </button>
            ))}
          </div>
        )}
        {"note" in b && !(b.type === "logo" && b.src) && (
          <label className="field">
            {b.type === "couple" ? "Segunda coluna" : "Complemento"}
            <input
              maxLength={b.type === "image" ? 32 : 240}
              value={b.note}
              onChange={(e) => update({ ...b, note: e.target.value }, "note")}
            />
          </label>
        )}
        {b.type === "image" && !b.src && (
          <label className="field">
            Arte da capa
            <select
              value={b.theme}
              onChange={(e) => {
                const theme = e.target.value as typeof b.theme;
                update({ ...b, theme, alt: emailCoverAlt[theme] });
              }}
            >
              {Object.keys(emailCoverAlt).map((theme) => (
                <option key={theme}>{theme}</option>
              ))}
            </select>
          </label>
        )}
        {(hasImage || b.type === "logo") && (
          <>
            <UploadImage apply={(src) => update({ ...b, src })} />
            {b.src?.startsWith("/") ? (
              <button type="button" className="textAction" onClick={() => update({ ...b, src: "" })}>
                Remover imagem enviada
              </button>
            ) : (
              url("src", "Imagem personalizada (URL)")
            )}
          </>
        )}
        {hasImage && (
          <>
            <label className="field">
              Texto alternativo
              <input
                maxLength={240}
                value={b.alt || ""}
                onChange={(e) => update({ ...b, alt: e.target.value }, "alt")}
              />
            </label>
          </>
        )}
        {hasLink && (
          <>
            {url("href", b.type === "button" ? "Link de destino" : "Link de destino (opcional)")}
            <span className="row sub">
              <span className="greenText">
                <ChartNoAxesCombined size={15} />
              </span>
              Cliques rastreados no CRM
            </span>
            <hr />
          </>
        )}
        {color && "color" in b && (
          <div className="edGroup">
            <h4>{b.type === "button" ? "Cor de fundo" : "Cor"}</h4>
            <div className="row colors">
              <label>
                <input
                  type="color"
                  aria-label="Escolher cor"
                  value={color}
                  onChange={(e) => update({ ...b, color: e.target.value }, "color")}
                />
                {color.toUpperCase()}
              </label>
              {colors.map((value) => (
                <button
                  type="button"
                  key={value}
                  aria-label={"Cor " + value}
                  style={{ background: value }}
                  onClick={() => update({ ...b, color: value })}
                />
              ))}
            </div>
          </div>
        )}
        {"align" in b && (
          <div className="edGroup">
            <h4>Alinhamento</h4>
            <div className="switches">
              {alignments.map(([value, title, Align]) => (
                <button
                  type="button"
                  aria-label={title}
                  key={value}
                  aria-pressed={b.align === value}
                  onClick={() => update({ ...b, align: value })}
                >
                  <Align size={16} />
                </button>
              ))}
            </div>
          </div>
        )}
        {num !== undefined && (
          <div className="edGroup">
            <div className="between">
              <h4>{b.type === "button" ? "Cantos arredondados" : "Tamanho"}</h4>
              <span className="badge gray">{num} px</span>
            </div>
            <input
              type="range"
              aria-label={b.type === "button" ? "Cantos arredondados" : "Ajustar tamanho"}
              min={b.type === "button" ? 0 : 10}
              max={b.type === "space" ? 96 : b.type === "button" ? 34 : 32}
              value={num}
              onChange={(e) =>
                update(
                  b.type === "button"
                    ? { ...b, radius: e.target.valueAsNumber }
                    : ({ ...b, size: e.target.valueAsNumber } as EmailBlock),
                  "range",
                )
              }
            />
          </div>
        )}
        {onSave && (
          <>
            <hr />
            <button type="button" className="textAction" onClick={onSave} disabled={busy}>
              <BookmarkPlus size={16} />
              Salvar bloco
            </button>
          </>
        )}
      </div>
    </>
  );
}
type Snapshot = { blocks: EmailBlock[]; selected: number };
type DragSource = { index: number } | { block: EmailBlock };

export function EmailEditor(props: EditorProps) {
  const { blocks, onChange, sender, templates, onDelete, onSave, onTest } = props;
  const [mobile, setMobile] = useState(false);
  const [selectedIndex, select] = useState(Math.max(0, blocks.length - 1));
  const selected = Math.min(selectedIndex, blocks.length - 1);
  const current = blocks[selected];
  const [saved, setSaved] = useState(false);
  const [preview, showPreview] = useState(false);
  const [saving, setSaving] = useState<"template" | "block">();
  const [remove, setRemove] = useState<SavedEmailItem>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [before, setBefore] = useState<Snapshot[]>([]);
  const [after, setAfter] = useState<Snapshot[]>([]);
  const group = useRef<string | undefined>(undefined);
  const drag = useRef<DragSource | null>(null);
  const [drop, setDrop] = useState<number>();
  const properties = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const library = templates.filter((it) => it.kind === "block" && it.blocks.length === 1);
  const full = blocks.length >= MAX_EMAIL_BLOCKS;
  function edit(next: EmailBlock[], index: number, property?: string) {
    if (next.length > MAX_EMAIL_BLOCKS) return;
    if (!property || property !== group.current) {
      setBefore((items) => [...items.slice(-39), { blocks, selected }]);
      setAfter([]);
    }
    group.current = property;
    setError("");
    setNotice("");
    select(Math.max(0, index));
    onChange(next);
  }
  function history(redo: boolean) {
    const items = redo ? after : before;
    const step = items.at(-1);
    if (!step) return;
    group.current = undefined;
    const add = { blocks, selected };
    setBefore(redo ? [...before, add] : before.slice(0, -1));
    setAfter(redo ? after.slice(0, -1) : [...after, add]);
    setError("");
    setNotice("");
    select(Math.max(0, step.selected));
    onChange(step.blocks);
  }
  function discard() {
    edit(
      blocks.filter((_, i) => i !== selected),
      Math.min(selected, blocks.length - 2),
    );
  }
  function insert(source: DragSource, index: number) {
    const next = [...blocks];
    let block: EmailBlock | undefined;
    if ("index" in source) {
      block = next.splice(source.index, 1)[0];
      if (index > source.index) index--;
      if (index === source.index) return;
    } else {
      if (full) return;
      block = { ...source.block };
    }
    if (!block) return;
    next.splice(index, 0, block);
    edit(next, index);
    requestAnimationFrame(() =>
      canvas.current?.querySelector(".piece.sel")?.scrollIntoView({ block: "nearest" }),
    );
  }
  function startDrag(e: DragEvent, source: DragSource) {
    drag.current = source;
    e.dataTransfer.setData("text/plain", "Bloco de e-mail");
    e.dataTransfer.effectAllowed = "index" in source ? "move" : "copy";
  }
  function dragIndex(e: DragEvent) {
    const item = (e.target as HTMLElement).closest<HTMLElement>(".piece");
    if (!item) return blocks.length;
    const rect = item.getBoundingClientRect();
    return Number(item.dataset.index) + (e.clientY > rect.top + rect.height / 2 ? 1 : 0);
  }
  function endDrag() {
    drag.current = null;
    setDrop(undefined);
  }
  function controls(index: number) {
    return (
      <div className="floatTools">
        <span title="Arrastar">
          <GripVertical size={15} />
        </span>
        <IconAction
          label="Mover para cima"
          icon={ArrowUp}
          disabled={index === 0}
          onClick={() => insert({ index }, index - 1)}
        />
        <IconAction
          label="Mover para baixo"
          icon={ArrowDown}
          disabled={index === blocks.length - 1}
          onClick={() => insert({ index }, index + 2)}
        />
        <IconAction
          label="Duplicar bloco"
          icon={Copy}
          disabled={full}
          onClick={() => current && insert({ block: current }, index + 1)}
        />
        <IconAction label="Excluir bloco" icon={Trash2} onClick={discard} />
      </div>
    );
  }
  function tile(block: EmailBlock, item?: SavedEmailItem) {
    const [label, Icon] = blockTypes[block.type];
    const button = (
      <button
        type="button"
        key={item?.id || block.type}
        className="tile"
        disabled={full}
        draggable={!full}
        data-block={block.type}
        onDragStart={(e) => startDrag(e, { block })}
        onDragEnd={endDrag}
        onClick={() => insert({ block }, selected + 1)}
      >
        <Icon className="ic" size={21} />
        <span>{item?.name || label}</span>
      </button>
    );
    return item && onDelete ? (
      <div key={item.id} className="savedTile">
        {button}
        <IconAction
          label={`Excluir bloco salvo ${item.name}`}
          icon={Trash2}
          onClick={() => setRemove(item)}
        />
      </div>
    ) : (
      button
    );
  }
  async function run(action: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(message);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível concluir. Tente novamente.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const issue = validateEmailContent(blocks);
  const status: ReactNode = error ? (
    <div className="edError" role="alert">
      {error}
    </div>
  ) : notice ? (
    <div className="edNotice" role="status">
      {notice}
    </div>
  ) : null;
  const showSave = (kind: "template" | "block") => {
    setError("");
    setNotice("");
    setSaving(kind);
  };
  const saveName = saving === "block" && current ? blockTypes[current.type][0] : props.name;
  const openPreview = () => {
    setError("");
    setNotice("");
    showPreview(true);
  };
  return (
    <div
      className="panel edStudio"
      onBlur={() => {
        group.current = undefined;
      }}
    >
      <div className="between wrap edBar">
        <div className="row edName">
          <span className="tagIcon">
            <Mail size={17} />
          </span>
          <button type="button" title="Detalhes da campanha" onClick={props.onSettings}>
            <strong>{props.name || "Nova campanha"}</strong> <Pencil size={13} />
          </button>
          <span className="badge gray">{props.dirty ? "Alterado" : "Rascunho"}</span>
        </div>
        <div className="row wrap edButtons">
          <IconAction
            label="Desfazer"
            icon={Undo2}
            disabled={!before.length}
            onClick={() => history(false)}
          />
          <IconAction label="Refazer" icon={Redo2} disabled={!after.length} onClick={() => history(true)} />
          <span className="vline" />
          <button className="act small" type="button" onClick={openPreview}>
            <Eye size={15} />
            Prévia
          </button>
          {onSave && (
            <button
              className="act small"
              type="button"
              disabled={!blocks.length || busy}
              onClick={() => showSave("template")}
            >
              <Bookmark size={15} />
              Salvar modelo
            </button>
          )}
          <button
            className="act small"
            type="button"
            disabled={busy}
            onClick={() => void run(props.onDraft, "Rascunho salvo.")}
          >
            <Save size={15} />
            Salvar rascunho
          </button>
          <button className="act small green" type="button" disabled={busy} onClick={props.onContinue}>
            <ArrowRight size={15} />
            Continuar
          </button>
        </div>
      </div>
      {!preview && !saving && status}
      <div className="edMain">
        <aside className="toolcol">
          <div className="switches">
            <button type="button" aria-pressed={!saved} onClick={() => setSaved(false)}>
              Blocos
            </button>
            <button type="button" aria-pressed={saved} onClick={() => setSaved(true)}>
              Salvos{library.length ? ` (${library.length})` : ""}
            </button>
          </div>
          <p className="sub">{saved ? "Blocos reutilizáveis" : "Arraste ou clique para inserir."}</p>
          <div className="tiles">
            {saved
              ? library.map((item) => tile(item.blocks[0]!, item))
              : paletteTypes.filter((type) => type !== "logo").map((type) => tile(defaultEmailBlocks[type]))}
          </div>
          {saved && !library.length && (
            <div className="sub">
              {onSave ? "Selecione um bloco e use “Salvar bloco” para reutilizá-lo." : "Nenhum bloco salvo."}
            </div>
          )}
          {full && <div className="sub">Limite de {MAX_EMAIL_BLOCKS} blocos.</div>}
          <div className="toolsBottom">
            {!blocks.some((b) => b.type === "logo") && !full && (
              <button
                className="textAction"
                type="button"
                onClick={() =>
                  insert(
                    {
                      block: {
                        ...defaultEmailBlocks.logo,
                        text: sender.slice(0, 100) || "Minha marca",
                        note: "",
                      },
                    },
                    0,
                  )
                }
              >
                <Plus size={15} />
                Inserir marca
              </button>
            )}
            <button type="button" className="textAction" onClick={props.onTemplates}>
              <PanelsTopLeft size={16} /> Abrir modelos <ChevronRight size={14} />
            </button>
          </div>
        </aside>
        <section className="edSurface" aria-label="Área de edição">
          <div className="between wrap edCanvasBar">
            <Viewport mobile={mobile} onChange={setMobile} />
            {props.onVariant ? (
              <div className="row edVersions">
                Versão{" "}
                {["A", "B", "C"].map((v, i) => (
                  <button
                    type="button"
                    key={v}
                    className={props.variant === i ? "act small green" : "act small"}
                    aria-pressed={props.variant === i}
                    onClick={() => props.onVariant?.(i)}
                  >
                    {v}
                  </button>
                ))}
              </div>
            ) : (
              <span className="sub row">
                <Layers size={14} /> {blocks.length} {blocks.length === 1 ? "bloco" : "blocos"}
              </span>
            )}
          </div>
          <div
            className={mobile ? "edMail mobile" : "edMail"}
            ref={canvas}
            onDragOver={(e) => {
              if (drag.current) {
                e.preventDefault();
                setDrop(dragIndex(e));
              }
            }}
            onDragLeave={(e) => {
              if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget))
                setDrop(undefined);
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (drag.current) insert(drag.current, dragIndex(e));
              endDrag();
            }}
          >
            {blocks.map((b, index) => (
              <div
                className={`piece ${selected === index ? "sel" : ""} ${drop === index ? "beforeDrop" : drop === blocks.length && index === blocks.length - 1 ? "afterDrop" : ""}`}
                key={index}
                draggable
                data-index={index}
                onDragStart={(e) => startDrag(e, { index })}
                onDragEnd={endDrag}
              >
                <button
                  type="button"
                  className="pickPiece"
                  aria-label={`Editar ${blockTypes[b.type][0].toLowerCase()} · bloco ${index + 1}`}
                  aria-pressed={index === selected}
                  onClick={() => {
                    select(index);
                    if (
                      properties.current &&
                      properties.current.offsetTop > (canvas.current?.offsetTop ?? 0) + 100
                    )
                      properties.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
                  }}
                >
                  <span className="edPart">
                    <Piece block={b} />
                  </span>
                </button>
                {selected === index && controls(index)}
              </div>
            ))}
            {!blocks.length && (
              <div className="emptyCanvas">Arraste um bloco ou toque em um item da biblioteca.</div>
            )}
            <Footer sender={sender} />
          </div>
        </section>
        <aside className="edProperties" ref={properties}>
          <Properties
            block={current}
            update={(next, key) =>
              edit(
                blocks.map((b, i) => (i === selected ? next : b)),
                selected,
                key,
              )
            }
            busy={busy}
            onSave={onSave ? () => showSave("block") : undefined}
            onDelete={discard}
          />
        </aside>
      </div>
      {preview && (
        <CrmDialog
          icon={Eye}
          title="Prévia do e-mail"
          onClose={() => showPreview(false)}
          busy={busy}
          wide
          footer={
            <div className="between wrap edPreviewFooter">
              <span className="sub">
                Prévia personalizada para Ana Martins.{onTest && " O teste será enviado ao seu e-mail."}
              </span>
              {onTest && (
                <button
                  type="button"
                  className="act green"
                  disabled={!!issue || busy}
                  onClick={() => void run(onTest, "E-mail de teste enviado.")}
                >
                  <Send size={15} />
                  Enviar teste
                </button>
              )}
            </div>
          }
        >
          <div className="stack">
            <div className="between wrap">
              <div className="fill">
                <h3>{personalize(props.subject, "Ana Martins", sender) || "Sem assunto"}</h3>
                <div className="sub">{sender}</div>
                <div className="sub">{personalize(props.preheader, "Ana Martins", sender)}</div>
              </div>
              <Viewport mobile={mobile} onChange={setMobile} />
            </div>
            {issue && <div className="edError">{issue}</div>}
            {status}
            <EmailPreview blocks={blocks} sender={sender} mobile={mobile} />
          </div>
        </CrmDialog>
      )}
      {saving && onSave && (
        <CrmDialog
          icon={Bookmark}
          title={saving === "block" ? "Salvar bloco" : "Salvar como modelo"}
          busy={busy}
          onClose={() => setSaving(undefined)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get("name") || "").trim();
              if (!name) {
                setError("Informe um nome.");
                return;
              }
              const data = {
                name,
                kind: saving,
                blocks: saving === "block" && current ? [current] : blocks,
              };
              const success = await run(
                () => onSave(data),
                saving === "block" ? "Bloco salvo na biblioteca." : "Modelo salvo na biblioteca.",
              );
              if (success) {
                setSaving(undefined);
                if (saving === "block") setSaved(true);
                else props.onTemplates();
              }
            }}
          >
            <label className="field">
              Nome do {saving === "block" ? "bloco" : "modelo"}
              <input
                name="name"
                maxLength={60}
                defaultValue={saveName.slice(0, 60)}
                required
                data-dialog-autofocus
              />
            </label>
            {status}
            <div>
              <button className="act green" type="submit" disabled={busy}>
                <Bookmark size={15} />
                Salvar {saving === "block" ? "bloco" : "modelo"}
              </button>
            </div>
          </form>
        </CrmDialog>
      )}
      {remove && onDelete && (
        <DeleteItem item={remove} onDelete={onDelete} close={() => setRemove(undefined)} />
      )}
    </div>
  );
}
