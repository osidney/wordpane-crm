"use client";
import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { salesAction } from "@/components/pipeline/sales-tools";
export function ConversationReturns({
  rows,
}: {
  rows: { id: string; name: string; due: number }[];
}) {
  const router = useRouter(),
    [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 60000);
    return () => clearInterval(timer);
  }, [router]);
  if (!rows.length) return null;
  return (
    <section className="rounded-2xl border bg-card p-4 sm:p-5">
      <h2 className="flex items-center gap-3 text-base font-semibold tracking-tight">
        <span className="grid size-8 place-items-center rounded-lg bg-brand-tint text-brand-text">
          <RotateCcw size={17} aria-hidden />
        </span>
        Conversas para retomar
      </h2>
      {rows.map((r) => (
        <div
          className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"
          key={r.id}
        >
          {r.due > Date.now() ? (
            <strong>{r.name}</strong>
          ) : (
            <Link href={"/inbox?conversation=" + encodeURIComponent(r.id)}>
              {r.name}
            </Link>
          )}
          <span>{new Date(r.due).toLocaleString("pt-BR")}</span>
          <button
            className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent"
            onClick={async () => {
              try {
                await salesAction({ action: "dismiss", conversation: r.id });
                router.refresh();
              } catch {
                setError("Falha ao concluir retorno.");
              }
            }}
          >
            {r.due > Date.now() ? "Retomar agora" : "Concluir"}
          </button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
