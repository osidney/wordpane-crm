"use client";
import { useEffect, useState } from "react";
import { sources } from "@/lib/prospect-source-options";
import styles from "./prospecting.module.css";

export { sources };
export const modes = {
  task: "Contato humano · criar tarefa",
  review: "IA · preparar mensagem para revisão",
  auto: "IA · enviar automaticamente pelo WhatsApp",
};
export const cadences = {
  once: "Uma vez",
  weekly: "Semanal",
  monthly: "Mensal",
};
export const searchStatuses = {
  queued: "Na fila",
  running: "Em andamento",
  completed: "Concluída",
  partial: "Parcial",
  failed: "Falhou",
};
export const companyStatuses = {
  new: "Nova",
  qualified: "Qualificada",
  discarded: "Descartada",
};
export type Search = {
  collectOnly?: boolean;
  details?: {
    source: keyof typeof sources;
    status: keyof typeof searchStatuses | "starting";
    found: number;
    error: string | null;
    cost: number | null;
    cap: number;
  }[];
  enrichSites?: boolean;
  specialistName?: string;
  specialistRevision?: number;
  id: string;
  query: string;
  location: string;
  service: string;
  sources: (keyof typeof sources)[];
  status: keyof typeof searchStatuses;
  found: number;
  error: string | null;
  createdAt: string;
  mode: keyof typeof modes;
  cadence: keyof typeof cadences;
  active: boolean;
  nextAt: string | null;
};
export type Apify = {
  configured: boolean;
  monthlyBudgetUsd: number;
  reservedUsd: number;
  maxResults: number;
  maxChargeUsd: number;
  searches: Search[];
};
export type Evidence = { url: string; label: string };
export type Permission = {
  channel: "whatsapp" | "email" | "instagram";
  allowed: boolean;
  source: string;
  date: string;
  destination: string;
};
export type Person = {
  name: string;
  role: string;
  email?: string;
  phone?: string;
  url?: string;
};
export type Match = {
  conversationId?: string | null;
  stageId?: string | null;
  funnelId?: string | null;
  id: string;
  name: string;
  channel: string;
  phone: string | null;
  leadId: string | null;
  clientFenceId: string | null;
  lastInteraction: string | null;
};
export type SearchOrigin = {
  sources?:(keyof typeof sources)[];
  searchId: string;
  query: string | null;
  location: string | null;
  service: string;
  foundAt: string;
  removedAt: string | null;
};
export type Company = {
  acquisition?: import("@/lib/acquisition").Acquisition;
  origins?: SearchOrigin[];
  whatsapp?: string | null;
  outreachState?: string | null;
  autoEnabled?: boolean;
  units?: {
    id: string;
    name: string;
    unit: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
  }[];
  discoveries?: (SearchOrigin & {
    observations?: {
      source: string;
      website?: string;
      phone?: string;
      email?: string;
      evidence?: Evidence[];
    }[];
  })[];
  whatsappPermission?: {
    allowed: boolean;
    source: string;
    date: string;
  } | null;
  cnpj: string | null;
  size: string | null;
  people: Person[];
  permissions: Permission[];
  crm?: {
    matches: Match[];
    lastInteraction: string | null;
    clientFenceId: string | null;
  };
  id: string;
  name: string;
  unit: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  website: string | null;
  phone: string | null;
  email: string | null;
  category: string | null;
  profiles: { platform: string; url: string }[];
  evidence: Evidence[];
  status: keyof typeof companyStatuses;
  notes: string | null;
  ownerId: string | null;
  nextAction: string | null;
  nextDue: string | null;
  contactId: string | null;
  leadId: string | null;
  services: string[];
};
export type Entry = {
  specialistId?: string | null;
  specialistName?: string | null;
  specialistRevision?: number | null;
  campaignId?: string | null;
  fit: "high" | "medium" | "low" | null;
  fitReason: string | null;
  due?: string | null;
  ownerId?: string | null;
  conversationId?: string | null;
  id: string;
  companyId: string;
  name: string;
  service: string;
  mode: string;
  state: string;
  summary: string | null;
  evidence: unknown;
  draft: string | null;
  reason: string | null;
  contactId: string | null;
  updatedAt: string;
};
export type Outreach = {
  canConfigure?: boolean;
  aiProblem?: string | null;
  items: Entry[];
  senders: { id: string; name: string; provider: string }[];
  templates: { id: string; name: string; body: string }[];
  policy: {
    sender: string | null;
    templateId: string | null;
    enabled: boolean;
  };
};
export type Pipeline = {
  funnels: { id: string; name: string }[];
  stages: { id: string; name: string; funnelId: string; kind: string }[];
};
export const usd = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "USD" });
export const when = (v: string) =>
  new Date(v).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
  });
export function localDate(value: string | null) {
  if (!value) return "";
  const d = new Date(value);
  return Number.isNaN(d.valueOf())
    ? ""
    : new Date(d.valueOf() - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16);
}
export function safeUrl(raw: string) {
  try {
    const url = new URL(raw);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
export async function api<T>(
  path: string,
  body?: unknown,
  method = "POST",
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    method: body === undefined ? "GET" : method,
    headers:
      body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(
      result?.error?.message ||
        (typeof result?.error === "string"
          ? result.error
          : "Não foi possível concluir a solicitação."),
    );
  return result;
}
export function useData<T>(path: string | null, version = 0) {
  const [value, setValue] = useState<{ path: string; data: T } | null>(null);
  const [failure, setFailure] = useState<{
    path: string;
    error: string;
  } | null>(null);
  useEffect(() => {
    if (!path) return;
    const c = new AbortController();
    setFailure(null);
    api<T>(path, undefined, "GET", c.signal)
      .then((data) => {
        if (!c.signal.aborted) setValue({ path, data });
      })
      .catch((e: Error) => {
        if (!c.signal.aborted) setFailure({ path, error: e.message });
      });
    return () => c.abort();
  }, [path, version]);
  return {
    data: value?.path === path ? value?.data : undefined,
    error: failure?.path === path ? failure?.error : undefined,
  };
}
export function Notice({
  message,
  error = false,
}: {
  message?: string | null;
  error?: boolean;
}) {
  return message ? (
    <p
      className={error ? styles.error : styles.notice}
      role={error ? "alert" : "status"}
    >
      {message}
    </p>
  ) : null;
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
    </label>
  );
}
