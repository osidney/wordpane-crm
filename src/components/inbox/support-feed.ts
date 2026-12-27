"use client";

import { useCallback, useEffect, useState } from "react";

export type Ticket = {
  id: string;
  title: string;
  company: string;
  status: "open" | "waiting_customer";
};
export type Summary = { active: boolean; open: number; canReply: boolean };
type Page = { page: number; total: number; canReply: boolean };
export type Queue = Page & { items: (Ticket & { updatedAt: string })[] };
export type Thread = Page & Ticket & {
  message: string;
  createdAt: string;
  replies: { id: string; author: string; message: string; createdAt: string }[];
};

export class SupportError extends Error {
  constructor(readonly unavailable: boolean, message?: string) {
    super(message || (unavailable ? "Suporte indisponível nesta instalação ou para seu perfil."
      : "Não foi possível consultar o suporte. Tente novamente."));
  }
}

export async function supportRequest<T>(query: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/inbox/support" + query, { cache: "no-store", ...init });
  const result = await response.json().catch(() => null);
  const unavailable = [401, 403, 404, 410].includes(response.status) || result?.active === false
    || response.redirected || (response.ok && !result);
  if (!response.ok || unavailable) throw new SupportError(unavailable, result?.error?.message);
  return result;
}

type Feed<T> = { query: string; data?: T; error?: string };

// Uma consulta por vez. Uma troca de página ou chamado jamais exibe os dados da consulta anterior.
export function useSupportFeed<T>(query: string, onUnavailable?: () => void) {
  const [state, setState] = useState<Feed<T>>();
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (document.hidden || loading) return;
      loading = true;
      try {
        const data = await supportRequest<T>(query, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        });
        if (!controller.signal.aborted) setState({ query, data });
      } catch (reason) {
        if (controller.signal.aborted) return;
        const error = reason instanceof SupportError ? reason : new SupportError(false);
        setState({ query, error: error.message });
        if (error.unavailable) onUnavailable?.();
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(load, 20000);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [query, revision, onUnavailable]);
  return { ...(state?.query === query ? state : {}), refresh };
}
