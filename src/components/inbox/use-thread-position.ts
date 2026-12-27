"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";

type Goal = "end" | "unread" | "manual";

/** Mantém a referência de leitura enquanto o histórico virtualizado e as mídias ganham altura. */
export function useThreadPosition(
  windowed: Virtualizer<HTMLDivElement, HTMLDivElement>,
  firstUnread: string | null,
  unreadIndex: number,
) {
  const scroll = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const goal = useRef<Goal>("end");
  const seeking = useRef(false);
  const last = useRef({ top: 0, height: 0 });

  const release = useCallback(() => {
    goal.current = "manual";
    seeking.current = false;
    windowed.cancelScroll();
  }, [windowed]);

  useLayoutEffect(() => {
    if (firstUnread) goal.current = "unread";
  }, [firstUnread]);

  const align = useCallback(() => {
    const el = scroll.current;
    if (!el || goal.current === "manual") return;
    if (goal.current === "unread" && unreadIndex >= 0) {
      const divider = marker.current;
      if (!divider) {
        // Fora da janela: montar a linha antes de usar a posição real do divisor.
        if (!seeking.current) {
          seeking.current = true;
          windowed.scrollToIndex(unreadIndex, { align: "start" });
        }
        return;
      }
      if (seeking.current) windowed.cancelScroll();
      seeking.current = false;
      const delta = divider.getBoundingClientRect().top - el.getBoundingClientRect().top - 12;
      if (Math.abs(delta) >= 1) el.scrollTop += delta;
    } else {
      el.scrollTop = el.scrollHeight;
    }
    last.current = { top: el.scrollTop, height: el.scrollHeight };
  }, [unreadIndex, windowed]);

  // O tamanho total estimado pode não mudar quando a janela troca de linhas.
  useLayoutEffect(() => { align(); });
  useLayoutEffect(() => {
    if (!content.current || !scroll.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(align);
    observer.observe(content.current);
    observer.observe(scroll.current);
    return () => observer.disconnect();
  }, [align]);

  const onScroll = () => {
    const el = scroll.current;
    if (!el || seeking.current) return;
    // Um scroll disparado por nossa própria correção não expressa intenção de leitura.
    if (goal.current !== "manual" &&
      (el.scrollHeight !== last.current.height || Math.abs(el.scrollTop - last.current.top) < 1)) return;
    goal.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24 ? "end" : "manual";
    return goal.current;
  };

  return { scroll, content, marker, release, onScroll };
}
