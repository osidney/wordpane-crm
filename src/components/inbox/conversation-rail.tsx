"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Inbox, LoaderCircle } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import { brandForAccount } from "@/components/channel-badge";
import { CHANNEL_LABEL } from "@/lib/channels";
import { channelNames, interaction, labels } from "@/lib/inbox-social";
import type { ConversationDto } from "@/lib/types";
import type { InboxEmail } from "@/lib/zernio-inbox";
import { AvatarChannel } from "./avatar-channel";
import { CustomerAvatar } from "./customer-avatar";
import styles from "./conversation-list.module.css";

type Item = ConversationDto | InboxEmail;
const itemKey = (item: Item) => "account" in item ? item.key : item.id;

export function ConversationPicture({ item, compact = false }: { item: Item; compact?: boolean }) {
  if ("account" in item) {
    const channel = item.portal ? "portal" : interaction(item) === "email" ? "email" :
      item.social && item.account.platform === "facebook" ? "facebook" : brandForAccount(item.account.platform);
    return (
      <AvatarChannel channel={channel}>
        <ContactAvatar name={item.name} seed={item.key} size="lg" src={item.picture} />
      </AvatarChannel>
    );
  }
  return (
    <AvatarChannel channel={item.channel} windowOpen={!compact && item.windowOpen}>
      <CustomerAvatar name={item.contact.name} channel={item.channel} seed={item.contact.id} size="lg" />
    </AvatarChannel>
  );
}

function unreadLabel(count?: number) {
  if (!count) return "Não lida";
  return count === 1 ? "1 mensagem não lida" : `${count} mensagens não lidas`;
}

export function UnreadBadge({ count }: { count?: number }) {
  const label = unreadLabel(count);
  return (
    <span className={styles.unreadCount} data-dot={!count || undefined} title={label}>
      <span aria-hidden>{count ? (count > 99 ? "99+" : count) : null}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function source(item: Item) {
  if ("account" in item) {
    if (item.portal) return "Portal do cliente";
    if (interaction(item) === "email") return "E-mail · " + item.account.name;
    const network = item.account.platform;
    const type = item.social ? labels[item.social.section] : "Direct";
    return type + " · " + (channelNames[network] ?? network);
  }
  const channel = CHANNEL_LABEL[item.channel];
  const account = item.accountName && item.accountName !== channel ? " · " + item.accountName : "";
  return (item.group ? "Grupo · " : "") + channel + account;
}

type Hint = { key: string; left: number; top: number; name: string; channel: string };

export function ConversationRail({
  items, selectedId, onSelect, onEmail, loading, toggle, filtered, onExpand,
}: {
  items: Item[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onEmail: (email: InboxEmail) => void;
  loading: boolean;
  toggle: ReactNode;
  filtered: boolean;
  onExpand: () => void;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [hint, setHint] = useState<Hint | null>(null);
  const activeIndex = items.findIndex(item => itemKey(item) === selectedId);

  // Conserva a seleção visível sem reposicionar a faixa a cada nova mensagem.
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId, loading]);
  useEffect(() => {
    if (!hint) return;
    const hide = () => setHint(null);
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    window.addEventListener("resize", hide);
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("resize", hide);
      window.removeEventListener("keydown", onEscape);
    };
  }, [hint]);

  function showHint(button: HTMLButtonElement, key: string, name: string, channel: string) {
    const rect = button.getBoundingClientRect();
    const horizontal = window.matchMedia("(max-width: 767px)").matches;
    setHint({
      key, name, channel,
      left: horizontal ? Math.max(8, Math.min(rect.left, window.innerWidth - 246)) : rect.right + 12,
      top: Math.max(8, Math.min(horizontal ? rect.bottom + 8 : rect.top, window.innerHeight - 92)),
    });
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = { ArrowUp: index - 1, ArrowLeft: index - 1, ArrowDown: index + 1,
      ArrowRight: index + 1, Home: 0, End: items.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    list.current?.children.item(next)?.querySelector("button")?.focus();
  }

  return (
    <section aria-label="Conversas minimizadas" className={styles.rail}>
      <div className={styles.railHead}>{toggle}</div>
      {loading ? (
        <span role="status" className={styles.emptyRail}>
          <LoaderCircle aria-hidden size={18} className="motion-safe:animate-spin" />
          <span className="sr-only">Carregando conversas…</span>
        </span>
      ) : items.length === 0 ? (
        <button
          type="button"
          className={styles.emptyRail}
          onClick={onExpand}
          aria-label={filtered ? "Nenhum resultado. Revisar filtros" : "Nenhuma conversa. Abrir lista"}
          title={filtered ? "Nenhum resultado. Revisar filtros" : "Nenhuma conversa. Abrir lista"}
        >
          <Inbox size={19} aria-hidden />
        </button>
      ) : (
        <ul ref={list} data-lista-chats className={styles.railItems} onScroll={() => setHint(null)}>
          {items.map((item, index) => {
            const key = itemKey(item);
            const external = "account" in item;
            const unread = external ? item.unread : item.unreadCount > 0;
            const name = external ? item.name : item.contact.name;
            const channel = source(item);
            const pinned = !external && item.pinnedAt;
            const label = [name, channel, unread && unreadLabel(item.unreadCount), pinned && "Conversa fixada"]
              .filter(Boolean).join(" · ");
            return (
              <li key={key}>
                <button
                  type="button"
                  className={styles.railItem}
                  aria-label={label}
                  aria-current={selectedId === key || undefined}
                  tabIndex={Math.max(0, activeIndex) === index ? 0 : -1}
                  onKeyDown={e => navigate(e, index)}
                  onPointerEnter={e => { if (e.pointerType !== "touch") showHint(e.currentTarget, key, name, channel); }}
                  onPointerLeave={() => setHint(null)}
                  onFocus={e => { if (e.currentTarget.matches(":focus-visible")) showHint(e.currentTarget, key, name, channel); }}
                  onBlur={() => setHint(null)}
                  onClick={() => {
                    setHint(null);
                    if (external) onEmail(item);
                    else onSelect(item.id);
                  }}
                >
                  <span className={styles.chatAvatar}>
                    <ConversationPicture item={item} compact />
                    {unread && <UnreadBadge count={item.unreadCount} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {hint && items.some(item => itemKey(item) === hint.key) && createPortal(
        <div className={styles.railHint} role="tooltip" style={{ left: hint.left, top: hint.top }}>
          <strong>{hint.name}</strong><span>{hint.channel}</span>
        </div>,
        document.body,
      )}
    </section>
  );
}
