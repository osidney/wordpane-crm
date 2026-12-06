"use client";
import { RotateCcw } from "lucide-react";
import styles from "./day.module.css";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { salesAction } from "@/components/pipeline/sales-tools";
export function ConversationReturns({
  rows,
  timezone,
}: {
  timezone: string;
  rows: { id: string; name: string; due: number }[];
}) {
  const router = useRouter(),
    [error, setError] = useState("");
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 60000);
    return () => clearInterval(timer);
  }, [router]);
  return (
    <section id="conversas-para-retomar" className={styles.sidePanel}>
      <h2 className={styles.sideHeading}>
        <span className={styles.sideIcon}>
          <RotateCcw size={17} aria-hidden />
        </span>
        Conversas para retomar
        <span className={styles.sideCount}>{rows.length}</span>
      </h2>
      {rows.length === 0 && <p className={styles.sideEmpty}>Você não tem conversas adiadas para retomar.</p>}
      {rows.map((r) => (
        <div
          className={styles.returnRow}
          key={r.id}
        >
          {r.due > Date.now() ? (
            <strong>{r.name}</strong>
          ) : (
            <Link href={"/inbox?conversation=" + encodeURIComponent(r.id)}>
              {r.name}
            </Link>
          )}
          <span>{new Date(r.due).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone })}</span>
          <button
            className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent"
            onClick={async () => {
              try {
                const reopen = r.due > Date.now();
                await salesAction({ action: "dismiss", conversation: r.id });
                if (reopen) router.push("/inbox?conversation=" + encodeURIComponent(r.id));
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
      {error && <p className={styles.sideEmpty} role="alert">{error}</p>}
    </section>
  );
}
