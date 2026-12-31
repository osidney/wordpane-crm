"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BriefcaseBusiness, CalendarClock, ChevronRight, Landmark } from "lucide-react";
import { businessIcons as icons } from "@/components/ui/business-icons";
import { RecordStatus } from "@/components/ui/record-status";
import {
  businessDate,
  conversationBusinesses,
  type InboxRecordGroup,
  type BusinessConversationRecord,
} from "@/lib/business-conversation";

function RecordLink({
  record,
  timezone,
}: {
  record: BusinessConversationRecord;
  timezone: string;
}) {
  const day = businessDate(record, timezone);
  return (
    <Link
      href={record.href}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-lg border bg-card p-2.5 hover:border-brand-soft hover:bg-brand-tint focus-visible:outline-2 focus-visible:outline-brand"
    >
      <div className="min-w-0 space-y-1.5">
        <p className="break-words text-sm font-semibold">{record.title}</p>
        {record.detail && (
          <p className="break-words text-xs text-text-2">{record.detail}</p>
        )}
        {record.status && (
          <RecordStatus tone={record.tone}>{record.status}</RecordStatus>
        )}
        {day && (
          <p className="flex items-start gap-1.5 text-xs text-text-2">
            <CalendarClock size={14} className="mt-px shrink-0" aria-hidden />
            {record.date?.label} · {day}
          </p>
        )}
      </div>
      <ChevronRight size={16} className="mt-0.5 text-text-2" aria-hidden />
    </Link>
  );
}

export function BusinessRecordPanel({
  conversationId,
  contactId,
  refreshKey,
}: {
  conversationId: string;
  contactId: string;
  refreshKey: number;
}) {
  const [response, setResponse] = useState<{
    groups: InboxRecordGroup[];
    timezone: string;
    contactId?: string;
    source: string;
  }>();
  const [error, setError] = useState(false);
  useEffect(() => {
    setError(false);
    const abort = new AbortController();
    void fetch(
      "/api/conversations/" +
        encodeURIComponent(conversationId) +
        "/business-records",
      { signal: abort.signal },
    )
      .then(async (result) => {
        if (!result.ok) throw new Error();
        const body = (await result.json()) as NonNullable<typeof response>;
        if (!abort.signal.aborted) {
          setResponse({ ...body, source: conversationId });
          setError(false);
        }
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => abort.abort();
  }, [conversationId, refreshKey]);
  if (error)
    return (
      <p className="rounded-xl border p-3 text-sm text-text-2" role="status">
        Não foi possível consultar os registros de negócios.
      </p>
    );
  if (
    response?.source !== conversationId ||
    !response.groups.length ||
    (response.contactId && response.contactId !== contactId)
  )
    return null;
  return (
    <section aria-label="Registros do cliente" className="space-y-3">
      <h4 className="flex items-center gap-2 text-sm font-semibold">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-tint text-brand-text">
          <BriefcaseBusiness size={16} aria-hidden />
        </span>
        Registros do cliente
        {response.contactId && response.groups.some(group => group.module !== "inter") && (
          <Link
            href={
              "/negocios?guia=clientes&contato=" +
              encodeURIComponent(response.contactId)
            }
            prefetch={false}
            className="ml-auto shrink-0 text-xs text-brand-text hover:underline"
          >
            Ver histórico
          </Link>
        )}
      </h4>
      {response.groups.map(({ module, records }) => {
        const Icon = module === "inter" ? Landmark : icons[module];
        return (
          <div
            key={module}
            className="space-y-2 rounded-xl border bg-subtle p-2.5"
          >
            <h5 className="flex items-center gap-2 text-sm font-medium">
              <Icon size={15} className="text-brand-text" aria-hidden />
              {module === "inter" ? "Banco Inter Empresas" : conversationBusinesses[module].name}
            </h5>
            {records.slice(0, 2).map((record) => (
              <RecordLink
                key={record.id}
                record={record}
                timezone={response.timezone}
              />
            ))}
            {records.length > 2 && (
              <details className="space-y-2 text-xs">
                <summary className="cursor-pointer py-1 font-medium text-brand-text">
                  Ver mais registros
                </summary>
                {records.slice(2).map((record) => (
                  <RecordLink
                    key={record.id}
                    record={record}
                    timezone={response.timezone}
                  />
                ))}
              </details>
            )}
          </div>
        );
      })}
    </section>
  );
}
