"use client";
import { useState, useEffect, useRef } from "react";
import { Layers, ChevronDown, Check, Settings2, Search } from "lucide-react";
import { ChannelBadge, brandForAccount } from "@/components/channel-badge";
import type { Destination } from "@/server/marketing/social-api";
import c from "./social-scope.module.css";
export function SocialIcon({ network }: { network: string }) {
  const brand = brandForAccount(network);
  return brand ? (
    <ChannelBadge channel={brand} className="size-5 shrink-0" />
  ) : (
    <Layers size={18} />
  );
}
export function ProfilePicker({
  profiles,
  current,
  disabled,
  choose,
  connections,
  connection,
  manage,
  units,
}: {
  profiles: Destination[];
  current?: Destination;
  disabled: boolean;
  choose: (id: string, k: string) => void;
  connections: { id: string; label: string }[];
  connection: string;
  manage: () => void;
  units: boolean;
}) {
  const [open, toggle] = useState(false),
    [query, set] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(e: PointerEvent) {
      if (!box.current?.contains(e.target as Node)) toggle(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);
  const visible = profiles.filter((p) =>
    (p.name + " " + p.platform)
      .toLowerCase()
      .includes(query.trim().toLowerCase().replace(/^@/, "")),
  );
  const select = (id: string, k = connection) => {
    toggle(false);
    choose(id, k);
  };
  return (
    <div
      className={c.picker}
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          toggle(false);
          box.current?.querySelector("button")?.focus();
        }
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          set("");
          toggle(!open);
        }}
      >
        {current ? (
          <SocialIcon network={current.platform} />
        ) : (
          <Layers size={17} />
        )}
        <span>
          {current?.name ??
            (units
              ? "Unidades do Google"
              : "Todos os perfis · " + profiles.length)}
        </span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className={c.pop}>
          {connections.length > 1 && (
            <label>
              Conexão
              <select
                value={connection}
                onChange={(e) => select("", e.target.value)}
              >
                {connections.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <strong>{units ? "Unidades do Google" : "Perfis da conexão"}</strong>
          <div className={c.row}>
            <Search size={16} />
            <input
              autoFocus
              type="search"
              placeholder="Buscar por nome, rede ou @perfil"
              aria-label="Buscar perfil"
              value={query}
              onChange={(e) => set(e.target.value)}
            />
          </div>
          <div className={c.options}>
            {!units && !query && (
              <button aria-pressed={!current} onClick={() => select("")}>
                <Layers size={18} />
                Todos os perfis · {profiles.length}
                {!current && <Check size={16} />}
              </button>
            )}
            {visible.map((a) => (
              <button
                key={a.id}
                aria-pressed={current?.id === a.id}
                onClick={() => select(a.id)}
              >
                <SocialIcon network={a.platform} />
                <span>{a.name}</span>
                {current?.id === a.id && <Check size={16} />}
              </button>
            ))}
            {!visible.length && <small>Nenhum perfil encontrado.</small>}
          </div>
          <button
            onClick={() => {
              toggle(false);
              manage();
            }}
          >
            <Settings2 size={16} />
            Gerenciar contas
          </button>
        </div>
      )}
    </div>
  );
}
