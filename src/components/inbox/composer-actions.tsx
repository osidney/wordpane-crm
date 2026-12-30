"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { CalendarClock, FileText, Package, Paperclip, Plus, ReceiptText, ShoppingBag, Utensils } from "lucide-react";
import { cn } from "@/lib/utils";
import { chatTool } from "./chat-layout";

export type CommercialActions = {
  orders?: () => void;
  billing?: () => void;
  proposal?: () => void;
};

type Actions = CommercialActions & {
  attach?: () => void;
  product?: () => void;
  food?: () => void;
  schedule?: () => void;
};

export function availableComposerActions(actions: Actions) {
  const options = [
    { label: "Anexar arquivo", icon: Paperclip, run: actions.attach, group: "file" },
    { label: "Enviar produto da loja", icon: ShoppingBag, run: actions.product, group: "catalog" },
    { label: "Enviar cardápio", icon: Utensils, run: actions.food, group: "catalog" },
    { label: "Compartilhar pedido", icon: Package, run: actions.orders, group: "catalog" },
    { label: "Enviar cobrança", icon: ReceiptText, run: actions.billing, group: "sales" },
    { label: "Enviar proposta", icon: FileText, run: actions.proposal, group: "sales" },
    { label: "Agendar atendimento", icon: CalendarClock, run: actions.schedule, group: "agenda" },
  ];
  return options.filter(option => option.run);
}

export function ComposerActions({ disabled, onOpen, ...actions }: Actions & {
  disabled: boolean;
  onOpen: () => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [initial, setInitial] = useState<"first" | "last" | null>(null);
  const items = availableComposerActions(actions);
  const visible = initial !== null && !disabled && items.length > 0;

  useEffect(() => {
    if (!visible) {
      setInitial(null);
      return;
    }
    const buttons = menu.current?.querySelectorAll("button");
    buttons?.[initial === "last" ? buttons.length - 1 : 0]?.focus();
    function outside(event: Event) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setInitial(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
    };
  }, [visible, initial]);

  function open(start: "first" | "last") {
    onOpen();
    setInitial(start);
  }
  function close() {
    setInitial(null);
    trigger.current?.focus({ preventScroll: true });
  }
  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (visible && (event.key === "Escape" || event.key === "Tab")) {
      if (event.key === "Escape") {
        event.stopPropagation();
        event.preventDefault();
      }
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const last = event.key === "ArrowUp" || event.key === "End";
    if (!visible) return open(last ? "last" : "first");
    const buttons = Array.from(menu.current?.querySelectorAll("button") ?? []);
    const current = buttons.findIndex(button => button === event.target);
    const delta = last ? -1 : 1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (current + delta + buttons.length) % buttons.length;
    buttons[next]?.focus();
  }

  if (!items.length) return null;
  return <div className="contents" ref={root} onKeyDown={navigate}>
    <button ref={trigger} type="button" aria-label="Mais ações" title="Mais ações"
      aria-expanded={visible} aria-haspopup="menu" aria-controls={visible ? id : undefined}
      className={cn(chatTool, "rounded-lg bg-brand-tint text-brand-ink hover:bg-brand-soft")}
      disabled={disabled} onClick={() => visible ? close() : open("first")}>
      <Plus size={19} className={cn("motion-safe:transition-transform", visible && "rotate-45")} aria-hidden />
    </button>
    {visible && <div ref={menu} id={id} role="menu" aria-label="Ações da conversa"
      className="absolute bottom-full left-0 z-30 mb-2 max-h-[60dvh] w-64 max-w-full overflow-y-auto overscroll-contain rounded-2xl border bg-popover p-1.5 text-popover-foreground shadow-pop">
      {items.map(({ label, icon: Icon, run, group }, index) => (
        <div key={label} role="none" className={cn(index > 0 && items[index - 1]?.group !== group && "mt-1 border-t pt-1")}>
          <button type="button" role="menuitem" tabIndex={-1}
            className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-brand-tint focus-visible:bg-brand-tint focus-visible:outline-none sm:min-h-10"
            onClick={() => { close(); run?.(); }}>
            <Icon aria-hidden size={17} strokeWidth={1.8} className="shrink-0 text-brand-ink" />
            {label}
          </button>
        </div>
      ))}
    </div>}
  </div>;
}
