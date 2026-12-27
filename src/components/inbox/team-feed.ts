"use client";

import { useCallback, useEffect, useState } from "react";
import { useEvents } from "@/components/use-events";

export const endpoint = "/api/inbox/team";

export class TeamRequestError extends Error {
  constructor(readonly status: number) {
    super(status === 401 || status === 403 || status === 404
      ? "Conversa indisponível. Confira seu acesso e a equipe."
      : "Não foi possível atualizar as mensagens. Tente de novo.");
  }
}

export async function requestTeam<T>(query: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(endpoint + query, { ...init, cache: "no-store" });
  if (!response.ok) throw new TeamRequestError(response.status);
  return response.json();
}

export function changeTeam<T>(method: "POST" | "PATCH", data: unknown) {
  return requestTeam<T>("", {
    method, body: JSON.stringify(data), headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
  });
}

export function useTeamFeed<T>(query: string) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEvents({ onTeamUpdated: refresh, onReconnect: refresh });
  useEffect(() => {
    const visible = () => { if (!document.hidden) refresh(); };
    document.addEventListener("visibilitychange", visible);
    const timer = setInterval(visible, 60000);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh]);

  useEffect(() => {
    const controller = new AbortController();
    requestTeam<T>(query, { signal: controller.signal })
      .then(result => {
        if (controller.signal.aborted) return;
        setError("");
        setData(result);
      })
      .catch(reason => {
        if (controller.signal.aborted) return;
        if (reason instanceof TeamRequestError && reason.status < 500) setData(undefined);
        setError(reason instanceof TeamRequestError ? reason.message : "Verifique sua conexão.");
      });
    return () => controller.abort();
  }, [query, revision]);
  return { data, error, revision, refresh };
}
