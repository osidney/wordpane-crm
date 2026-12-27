"use client";
import { useState, useEffect, useRef } from "react";
import { Layers, ChevronDown, Check, Settings2, Search } from "lucide-react";
import { ChannelBadge, brandForAccount } from "@/components/channel-badge";
import type { Destination } from "@/server/marketing/social-api";
import c from "./social-scope.module.css";
export function SocialIcon({ network }: { network?: string }) {
  if (!network) return null;
  const channel =
    network === "facebook" ? "facebook" : brandForAccount(network);
  if (network === "pinterest")
    return (
      <svg
        role="img"
        aria-label="Pinterest"
        className="size-5 shrink-0"
        viewBox="0 0 24 24"
      >
        <circle cx="12" cy="12" r="12" fill="#e60023" />
        <path
          fill="white"
          d="M8 22c-.2-1.6.1-3.2.4-4.4l1.2-5.2S9.3 11.6 9.3 10.6c0-1.7.8-3 2.1-3 1 0 1.5.8 1.5 1.7 0 1.1-.7 2.7-1 4-.3 1.2.6 2.2 1.8 2.2 2.2 0 3.7-2.8 3.7-6 0-2.5-1.8-4.3-4.9-4.3-3.6 0-5.9 2.6-5.9 5.5 0 1 .3 2 .9 2.5l-.4 1.9c-1.6-.7-2.6-2.5-2.6-4.6 0-3.8 3-7.2 8.2-7.2 4.4 0 7 3 7 6.4 0 4.5-2.4 7.6-5.9 7.6-1.3 0-2.4-.7-2.8-1.4-.6 2.4-.9 4.2-2.4 6.4Z"
        />
      </svg>
    );
  return channel ? (
    <ChannelBadge channel={channel} className="size-5" />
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
        <span className={c.profileName} title={current?.name}>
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
                <span className={c.profileName}>
                  Todos os perfis · {profiles.length}
                </span>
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
                <span className={c.profileName} title={a.name}>
                  {a.name}
                </span>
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
