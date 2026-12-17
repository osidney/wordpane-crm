"use client";

import { BusinessApproval } from "./business-approval";
import type { AssistedRecord } from "@/lib/business-operation";
import { ArrowUpRight, BriefcaseBusiness } from "lucide-react";
import { useEffect, useState } from "react";
import {
  businessDate,
  type BusinessConversationGroup,
} from "@/lib/business-conversation";
import {
  isVerticalId,
  verticalCatalog,
  type VerticalId,
} from "@/lib/verticals";

function operation(module: VerticalId, source: URL) {
  const page = new URL(source);
  const q = page.searchParams;
  switch (module) {
    case "legal":
      q.set("secao", "documentos");
      return ["Revisar documentos", page.pathname + page.search] as const;
    case "projects":
      q.set("guia", "etapas");
      return ["Acompanhar etapas", page.pathname + page.search] as const;
    case "agency":
      return [
        "Ver contratos da conta",
        page.pathname + page.search + "#contratos",
      ] as const;
    case "clinic":
    case "barber": {
      const id = q.get("paciente") || q.get("contato");
      if (!id) return;
      const params = new URLSearchParams({ guia: "agenda", contato: id });
      return [
        module === "clinic" ? "Agendar consulta" : "Agendar serviço",
        page.pathname + "?" + params,
      ] as const;
    }
    case "petshop":
      q.set("guia", "reservas");
      q.delete("reserva");
      return ["Ver reservas do tutor", page.pathname + page.search] as const;
    case "agro":
      return [
        "Consultar catálogo para cotação",
        "/agro?guia=catalogo",
      ] as const;
    case "aesthetics":
      return q.has("pacote")
        ? (["Consultar atendimentos", "/esteticas?guia=appointments"] as const)
        : (["Consultar pacotes", "/esteticas?guia=packages"] as const);
    case "food":
      q.delete("pedido");
      return ["Ver pedidos do cliente", page.pathname + page.search] as const;
  }
}

export function businessShortcuts(
  groups: BusinessConversationGroup[],
  consulted: string[],
) {
  return groups.flatMap(({ module, records }) => {
    if (
      !isVerticalId(module) ||
      !consulted.includes(verticalCatalog[module].name)
    )
      return [];
    const paths = records.slice(0, 5).flatMap((record) => {
      if (!record.href.startsWith(verticalCatalog[module].path + "?"))
        return [];
      const source = new URL(record.href, "https://crm.invalid");
      const shortcut = operation(module, source);
      return [{ record: record as AssistedRecord, shortcut }];
    });
    return paths.length ? [{ module, paths }] : [];
  });
}

function Records({
  thread,
  consulted,
  turn,
  done,
}: {
  turn: string;
  done: (message: string) => void;
  thread: string;
  consulted: string[];
}) {
  const [timezone, setTimezone] = useState("UTC");
  const [groups, setGroups] = useState<BusinessConversationGroup[] | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(
      "/api/inbox/agent-business?" + new URLSearchParams({ thread, turn }),
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!Array.isArray(data.groups)) throw Error();
        if (!controller.signal.aborted) {
          setTimezone(data.timezone);
          setGroups(data.groups);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setGroups(null);
      });
    return () => controller.abort();
  }, [thread, turn, attempt]);
  if (groups === undefined) return <p role="status">Consultando registros…</p>;
  if (groups === null)
    return (
      <p role="status">
        Não foi possível consultar os registros.{" "}
        <button
          type="button"
          className="font-semibold underline"
          onClick={() => {
            setGroups(undefined);
            retry((x) => x + 1);
          }}
        >
          Tentar novamente
        </button>
      </p>
    );
  const available = businessShortcuts(groups, consulted);
  if (!available.length)
    return (
      <p role="status">
        Nenhum registro consultado está disponível para seu acesso.
      </p>
    );
  return (
    <>
      <p className="text-text-2">
        Revise as operações autorizadas aqui. Os links abrem a ficha completa em
        outra aba.
      </p>
      {available.map(({ module, paths }) => (
        <section key={module} className="grid min-w-0 gap-1">
          <strong>{verticalCatalog[module].name}</strong>
          {paths.map(({ record, shortcut }) => (
            <div
              className="grid min-w-0 gap-1 rounded-lg border bg-card p-2"
              key={record.id}
            >
              <a
                href={record.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-w-0 items-center justify-between gap-1 break-words font-semibold hover:underline"
              >
                <span className="min-w-0">{record.title}</span>
                <ArrowUpRight size={14} aria-hidden className="shrink-0" />
              </a>
              {record.status && (
                <span className="text-text-2">{record.status}</span>
              )}
              {record.detail && <span>{record.detail}</span>}
              {record.date && (
                <span>
                  {record.date.label} · {businessDate(record, timezone)}
                </span>
              )}
              {record.operation && (
                <BusinessApproval
                  key={record.operation.token}
                  turn={turn}
                  thread={thread}
                  option={record.operation}
                  done={done}
                />
              )}
              {shortcut && (
                <a
                  href={shortcut[1]}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-fit font-semibold text-brand-text hover:underline"
                >
                  {shortcut[0]} ↗
                </a>
              )}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

export function BusinessShortcuts({
  thread,
  consulted,
  turn,
  done,
}: {
  turn: string;
  done: (message: string) => void;
  thread: string;
  consulted: string[];
}) {
  const [open, toggle] = useState(false);
  return (
    <details
      className="rounded-xl border bg-subtle p-2"
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold text-brand-text">
        <BriefcaseBusiness size={14} className="mr-1 inline" aria-hidden />
        Ações nos módulos consultados
      </summary>
      {open && (
        <div className="mt-2 grid max-h-72 min-w-0 gap-2 overflow-y-auto">
          <Records
            turn={turn}
            done={done}
            key={turn}
            thread={thread}
            consulted={consulted}
          />
        </div>
      )}
    </details>
  );
}
