"use client";

import { CatalogCardFields } from "./catalog-card-fields";
import type { MessageOptions } from "@/components/ui/message-variables";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { UazInteractive } from "@/lib/uazapi-interactive";

export type ButtonData = Extract<
  UazInteractive,
  { type: "buttons" }
>["buttons"][number];
export type Card = Extract<UazInteractive, { type: "carousel" }>["cards"][number];
export const blankButton = (): ButtonData => ({ type: "REPLY", text: "", id: "" });
export const blankCard = (): Card => ({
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
        <fieldset key={i} className="grid gap-2 rounded-xl border bg-card p-3 sm:grid-cols-2">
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
              mask={b.type === "CALL" ? "international" : undefined}
              value={b.id}
              onChange={(e) => update(i, { id: b.type === "CALL" ? e.target.value.replace(/\D/g, "") : e.target.value })}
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

export function InteractiveFields({ draft, onChange, disabled, catalogEndpoint, variables }: {
  variables?: MessageOptions;
  draft: UazInteractive;
  catalogEndpoint?: string;
  onChange: (draft: UazInteractive) => void;
  disabled?: boolean;
}) {
  function updateCard(index: number, patch: Partial<Card>) {
    if (draft.type !== "carousel") return;
    onChange({ ...draft, cards: draft.cards.map((card, i) => i === index ? { ...card, ...patch } : card) });
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      {draft.type === "carousel" && <CatalogCardFields key={catalogEndpoint} draft={draft} onChange={onChange}
        endpoint={catalogEndpoint} disabled={disabled}/>}
      <WhatsAppTextarea variables={variables} label="Mensagem" required rows={2} maxLength={1024}
        value={draft.text} onValueChange={text => onChange({ ...draft, text })} />
      {draft.type === "buttons" ? (
        <ButtonEditor items={draft.buttons} onChange={buttons => onChange({ ...draft, buttons })} />
      ) : (
        <>
          {draft.cards.map((card, i) => (
            <fieldset
              key={i}
              className="space-y-2 rounded-md border border-border p-3"
            >
              <legend>Cartão {i + 1}</legend>
              <WhatsAppTextarea variables={variables} label="Texto" required rows={2} maxLength={1024}
                value={card.text} onValueChange={text => updateCard(i, { text })} />
              <label className="grid gap-1 text-sm">
                URL HTTPS da imagem
                <Input
                  required
                  type="url"
                  maxLength={2048}
                  value={card.image}
                  onChange={(e) => updateCard(i, { image: e.target.value })}
                />
              </label>
              <ButtonEditor
                items={card.buttons}
                onChange={(items) => updateCard(i, { buttons: items })}
              />
              {draft.cards.length > 2 && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onChange({ ...draft, cards: draft.cards.filter((_, k) => k !== i) })}
                >
                  Remover cartão {i + 1}
                </Button>
              )}
            </fieldset>
          ))}
          {draft.cards.length < 10 && (
            <Button
              type="button"
              variant="outline"
              onClick={() => onChange({ ...draft, cards: [...draft.cards, blankCard()] })}
            >
              Adicionar cartão
            </Button>
          )}
        </>
      )}
    </fieldset>
  );
}
