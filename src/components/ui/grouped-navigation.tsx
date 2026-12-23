"use client";

import { Fragment,useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, X, type LucideIcon } from "lucide-react";
import { useModalDialog } from "./crm-dialog";
import s from "./grouped-navigation.module.css";

export type NavigationGroup<T extends string> = {
  label: string;
  icon?: LucideIcon;
  items: readonly { groupTitle?:string;value: T; label: string; icon?: LucideIcon }[];
};

function Sheet({ label, close, children }: {
  label: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useModalDialog();
  const title = useId();
  return (
    <dialog ref={dialog} className={s.sheet} aria-labelledby={title}
      onCancel={(event) => { event.preventDefault(); event.stopPropagation(); close(); }}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div>
        <div className={s.header}>
          <h2 id={title}>{label}</h2>
          <button type="button" aria-label="Fechar" onClick={close}><X size={18} aria-hidden /></button>
        </div>
        <div className={s.list}>{children}</div>
      </div>
    </dialog>
  );
}

export function GroupedNavigation<T extends string>({ label, groups, value, onChange }: {
  label: string;
  groups: readonly NavigationGroup<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const id = useId();
  const [open, setOpen] = useState<string | null>(null);
  const [mobile, setMobile] = useState(false);
  const visible = groups.filter(group => group.items.length);
  const active = visible.flatMap(group => group.items).find(item => item.value === value);

  useEffect(() => {
    if (!open && !mobile) return;
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !nav.current?.contains(event.target)) setOpen(null);
    }
    function resize() {
      if (trigger.current && !trigger.current.getClientRects().length) {
        setOpen(null);
        setMobile(false);
      }
    }
    document.addEventListener("pointerdown", outside);
    const observer = new ResizeObserver(resize);
    if (nav.current) observer.observe(nav.current);
    return () => {
      observer.disconnect();
      document.removeEventListener("pointerdown", outside);
    };
  }, [open, mobile]);

  function close() {
    setOpen(null);
    setMobile(false);
    trigger.current?.focus({ preventScroll: true });
  }

  function items(group: NavigationGroup<T>) {
    return group.items.map(({ value: key, label: title, icon: Icon,groupTitle }) => (<Fragment key={key}>{groupTitle&&<div className={s.title}>{groupTitle}</div>}
      <button type="button" key={key} className={s.item} aria-current={value === key ? "page" : undefined}
        onClick={() => { close(); onChange(key); }}>
        {Icon && <Icon size={17} aria-hidden />}
        {title}
        {value === key && <Check className={s.check} size={17} aria-hidden />}
      </button>
    </Fragment>));
  }

  if (!visible.length) return null;
  return (
    <nav ref={nav} className={s.nav} aria-label={label}>
      <div className={s.bar}
        onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(null); }}
        onKeyDown={event => {
          if (event.key === "Escape" && open) { event.stopPropagation(); close(); }
        }}>
        {visible.map((group, index) => {
          const first = group.items[0]!;
          const direct = group.items.length === 1;
          const Icon = direct ? first.icon ?? group.icon : group.icon ?? first.icon;
          const expanded = !direct && open === group.label;
          const current = group.items.some(item => item.value === value);
          return (
            <div key={group.label} className={s.group}>
              <button className={s.trigger} type="button"
                aria-current={current ? (direct ? "page" : "true") : undefined}
                aria-expanded={direct ? undefined : expanded}
                aria-controls={expanded ? id : undefined}
                onClick={event => {
                  event.currentTarget.focus({ preventScroll: true });
                  trigger.current = event.currentTarget;
                  setOpen(direct || expanded ? null : group.label);
                  if (direct) onChange(first.value);
                }}>
                {Icon && <Icon size={16} aria-hidden />}
                {direct ? first.label : group.label}
                {!direct && <ChevronDown size={15} aria-hidden />}
              </button>
              {expanded && (
                <div id={id} className={s.dropdown} role="group" aria-label={group.label}
                  data-end={index >= visible.length / 2}>
                  {items(group)}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button type="button" className={s.compact} aria-haspopup="dialog" aria-expanded={mobile}
        aria-label={active ? label + ": " + active.label : label}
        onClick={event => { trigger.current = event.currentTarget; setMobile(true); }}>
        {active?.icon && <active.icon size={18} aria-hidden />}
        {active?.label ?? label}
        <ChevronDown className={s.check} size={17} aria-hidden />
      </button>
      {mobile && (
        <Sheet label={label} close={close}>
          {visible.map(group => (
            <div key={group.label} role="group" aria-label={group.label}>
              {group.items.length > 1 && <div className={s.title}>{group.label}</div>}
              {items(group)}
            </div>
          ))}
        </Sheet>
      )}
    </nav>
  );
}
