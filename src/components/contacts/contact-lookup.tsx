"use client";

import { useEffect, useRef, useState } from "react";
import { CircleCheck, LoaderCircle, Search } from "lucide-react";
import {
  autofillContact, normalizeLookupCode, lookupFields, validCnpj,
  type LookupField, type LookupKind, type LookupSuggestions, type LookupValues,
} from "@/lib/contact-lookup";

type LookupStatus = { state: "idle" | "loading" | "found" | "error"; message?: string };
const neutral: LookupStatus = { state: "idle" };

export function useContactLookup({
  token, values, allowed, apply,
}: {
  token?: string;
  values: LookupValues;
  allowed?: readonly LookupField[];
  apply: (patch: LookupValues) => void;
}) {
  const [status, setStatus] = useState<Record<LookupKind, LookupStatus>>({ cnpj: neutral, cep: neutral });
  const active = useRef<Partial<Record<LookupKind, { controller: AbortController; timer: ReturnType<typeof setTimeout> }>>>({});
  const suggestions = useRef<LookupSuggestions>({});
  const latest = useRef({ values, allowed, apply });
  useEffect(() => { latest.current = { values, allowed, apply }; }, [values, allowed, apply]);
  useEffect(() => {
    const requests = active.current;
    return () => {
      for (const request of Object.values(requests)) {
        clearTimeout(request.timer);
        request.controller.abort();
      }
    };
  }, []);

  function cancel(kind: LookupKind) {
    const request = active.current[kind];
    if (request) {
      clearTimeout(request.timer);
      request.controller.abort();
      delete active.current[kind];
    }
    setStatus(current => ({ ...current, [kind]: neutral }));
  }

  function manual(field: string) {
    if (lookupFields.some(key => key === field)) delete suggestions.current[field as LookupField];
  }

  function run(kind: LookupKind, raw: string, immediate = false) {
    cancel(kind);
    const code = normalizeLookupCode(kind, raw);
    if (code.length !== (kind === "cnpj" ? 14 : 8)) return;
    if (kind === "cnpj" && !validCnpj(code)) {
      setStatus(current => ({ ...current, cnpj: { state: "error", message: "Confira os dígitos do CNPJ." } }));
      return;
    }
    const controller = new AbortController();
    setStatus(current => ({ ...current, [kind]: { state: "loading" } }));
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(token ? "/api/contact-registration/lookup" : "/api/contact-lookup", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind, value: code, ...(token ? { token } : {}) }),
          signal: controller.signal,
        });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) throw new Error(data.error?.message || "Não foi possível consultar agora.");
        const { patch, suggestions: next } = autofillContact(kind, code, data.fields, latest.current.values, suggestions.current, latest.current.allowed);
        suggestions.current = next;
        latest.current.values = { ...latest.current.values, ...patch };
        const filled = Object.values(patch).some(Boolean);
        if (Object.keys(patch).length) latest.current.apply(patch);
        setStatus(current => ({ ...current, [kind]: { state: "found",
          message: filled ? "Dados preenchidos. Confira antes de salvar." : "Consulta concluída. Os campos preenchidos foram preservados.",
        } }));
      } catch (error) {
        if (!controller.signal.aborted) setStatus(current => ({ ...current, [kind]: { state: "error",
          message: error instanceof Error ? error.message : "A consulta falhou. Preencha os campos manualmente.",
        } }));
      } finally {
        if (!controller.signal.aborted) delete active.current[kind];
      }
    }, immediate ? 0 : 350);
    active.current[kind] = { controller, timer };
  }

  return { run, cancel, manual, status, loading: status.cnpj.state === "loading" || status.cep.state === "loading" };
}

export function LookupFeedback({ kind, value, status, onRetry }: {
  kind: LookupKind; value: string; status: LookupStatus; onRetry: () => void;
}) {
  const code = normalizeLookupCode(kind, value);
  const ready = kind === "cnpj" ? validCnpj(code) : /^\d{8}$/.test(code);
  return <span className="flex min-h-5 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
    <span aria-live="polite" className="inline-flex items-center gap-1.5">
      {status.state === "loading" ? <><LoaderCircle className="animate-spin" size={14} aria-hidden />Consultando {kind.toUpperCase()}…</>
        : status.state === "found" ? <><CircleCheck className="text-brand-text" size={14} aria-hidden />{status.message}</>
        : status.state === "error" ? status.message : null}
    </span>
    {ready && (status.state === "idle" || status.state === "error") &&
      <button type="button" className="inline-flex items-center gap-1.5 font-medium text-brand-text hover:underline" onClick={onRetry}>
        <Search size={13} aria-hidden /> Consultar {kind.toUpperCase()}
      </button>}
  </span>;
}
