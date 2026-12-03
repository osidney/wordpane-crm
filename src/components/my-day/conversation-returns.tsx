"use client";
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
    <section className="rounded-xl border bg-background p-4">
      <h2 className="font-semibold">Conversas para retomar</h2>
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
