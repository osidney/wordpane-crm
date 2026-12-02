"use client";
import { useRef, useState } from "react";
import { GalleryHorizontalEnd, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  interactiveSchema,
  type UazInteractive,
} from "@/lib/uazapi-interactive";

type ButtonData = Extract<
  UazInteractive,
  { type: "buttons" }
>["buttons"][number];
type Card = Extract<UazInteractive, { type: "carousel" }>["cards"][number];
const blankButton = (): ButtonData => ({ type: "REPLY", text: "", id: "" });
const blankCard = (): Card => ({
  text: "",
  image: "",
  buttons: [blankButton()],
});
const selectClass =
  "rounded-md border border-border bg-background px-2 py-2 text-sm";
function ButtonEditor({
  items,
  onChange,
}: {
  items: ButtonData[];
  onChange: (items: ButtonData[]) => void;
}) {
  const update = (i: number, patch: Partial<ButtonData>) =>
    onChange(items.map((b, k) => (k === i ? { ...b, ...patch } : b)));
  return (
    <div className="space-y-2">
      {items.map((b, i) => (
        <fieldset key={i} className="grid gap-2 sm:grid-cols-2">
          <legend className="text-sm font-medium">Botão {i + 1}</legend>
          <label className="grid gap-1 text-sm">
            Rótulo
            <Input
              value={b.text}
              required
              maxLength={80}
              onChange={(e) => update(i, { text: e.target.value })}
            />
          </label>
          <label className="grid gap-1 text-sm">
            Ação
            <select
              className={selectClass}
              aria-label="Ação"
              value={b.type}
              onChange={(e) =>
                update(i, { type: e.target.value as ButtonData["type"] })
              }
            >
              <option value="REPLY">Responder</option>
              <option value="URL">Abrir link</option>
              <option value="COPY">Copiar</option>
              <option value="CALL">Ligar</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            {
              {
                REPLY: "Resposta",
                URL: "Link HTTPS",
                COPY: "Texto para copiar",
                CALL: "Telefone com DDI",
              }[b.type]
            }
            <Input
              required
              value={b.id}
              onChange={(e) => update(i, { id: e.target.value })}
            />
          </label>
          {items.length > 1 && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => onChange(items.filter((_, k) => k !== i))}
            >
              Remover botão {i + 1}
            </Button>
          )}
        </fieldset>
      ))}
      {items.length < 3 && (
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange([...items, blankButton()])}
        >
          Adicionar botão
        </Button>
      )}
    </div>
  );
}

export function UazapiInteractive({
  conversationId,
  onSent,
}: {
  conversationId: string;
  onSent: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    lock = useRef(false);
  const [type, setType] = useState<"buttons" | "carousel">("buttons"),
    [text, setText] = useState("");
  const [buttons, setButtons] = useState<ButtonData[]>([blankButton()]);
  const [cards, setCards] = useState<Card[]>([blankCard(), blankCard()]);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const updateCard = (i: number, patch: Partial<Card>) =>
    setCards(cards.map((c, k) => (i === k ? { ...c, ...patch } : c)));
  async function send() {
    if (lock.current) return;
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
      setText("");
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
      <button
        type="button"
        title="Enviar botões ou carrossel"
        aria-label="Enviar botões ou carrossel"
        className="rounded-md p-2 text-muted-foreground hover:bg-accent"
        onClick={() => dialog.current?.showModal()}
      >
        <GalleryHorizontalEnd size={18} />
      </button>
      <dialog
        ref={dialog}
        aria-label="Mensagem interativa"
        className="max-h-[85vh] w-[min(94vw,36rem)] overflow-y-auto rounded-xl border border-border bg-background p-5 text-foreground backdrop:bg-black/40"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
          className="space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Mensagem interativa</h2>
            <button
              type="button"
              aria-label="Fechar"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          <label className="grid gap-1 text-sm">
            Formato
            <select
              className={selectClass}
              aria-label="Formato"
              value={type}
              onChange={(e) => setType(e.target.value as typeof type)}
            >
              <option value="buttons">Botões</option>
              <option value="carousel">Carrossel</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Mensagem
            <Input
              required
              maxLength={1024}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          {type === "buttons" ? (
            <ButtonEditor items={buttons} onChange={setButtons} />
          ) : (
            <>
              {cards.map((card, i) => (
                <fieldset
                  key={i}
                  className="space-y-2 rounded-md border border-border p-3"
                >
                  <legend>Cartão {i + 1}</legend>
                  <label className="grid gap-1 text-sm">
                    Texto
                    <Input
                      required
                      value={card.text}
                      onChange={(e) => updateCard(i, { text: e.target.value })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm">
                    URL HTTPS da imagem
                    <Input
                      required
                      type="url"
                      value={card.image}
                      onChange={(e) => updateCard(i, { image: e.target.value })}
                    />
                  </label>
                  <ButtonEditor
                    items={card.buttons}
                    onChange={(items) => updateCard(i, { buttons: items })}
                  />
                  {cards.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setCards(cards.filter((_, k) => k !== i))}
                    >
                      Remover cartão {i + 1}
                    </Button>
                  )}
                </fieldset>
              ))}
              {cards.length < 10 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCards([...cards, blankCard()])}
                >
                  Adicionar cartão
                </Button>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div>
            <Button disabled={busy} type="submit">
              {busy ? "Enviando…" : "Enviar mensagem"}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
