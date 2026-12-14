"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import { Badge } from "@/components/ui/badge";
import type { Channel } from "@/lib/channels";
import s from "./connection-panel.module.css";

export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className={s.fact}>
      <small>{label}</small>
      <div>{children}</div>
    </div>
  );
}

export function ConnectionPanel({
  channel,
  name,
  badge,
  info,
  actions,
  children,
}: {
  channel: Channel;
  name: string;
  badge?: ReactNode;
  info: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className={s.panel} data-channel={channel}>
      <div className={s.row}>
        <div className={s.account}>
          <span className={s.logo}>
            <ChannelBadge channel={channel} className="size-6" />
          </span>
          <div>
            <strong>{name}</strong>
            <div>{badge ?? <Badge variant="success">Conectada</Badge>}</div>
          </div>
        </div>
        {info}
        <div className={s.actions}>
          {actions}
          {children && (
            <button
              type="button"
              aria-expanded={expanded}
              aria-label={actions ? "Detalhes de " + name : "Configurar " + name}
              onClick={() => setExpanded(!expanded)}
            >
              {!actions && (
                <>
                  <SlidersHorizontal size={15} aria-hidden />
                  Configurar
                </>
              )}
              <ChevronDown size={16} aria-hidden />
            </button>
          )}
        </div>
      </div>
      {children && (
        <div hidden={!expanded} className={s.details}>
          {children}
        </div>
      )}
    </section>
  );
}
