"use client";
import { RotateCcw } from "lucide-react";
import { DayList } from "./plan-body";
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
    <DayList id="conversas-para-retomar" title="Conversas para retomar" limit={3}
      icon={<RotateCcw size={19} aria-hidden />} empty="Você não tem conversas adiadas para retomar."
      notice={error && <p className={styles.sideEmpty} role="alert">{error}</p>}>
      {rows.map((r) => (
        <li className={styles.returnRow} key={r.id}>
          <div className={styles.copy}>
          {r.due > Date.now() ? (
            <strong>{r.name}</strong>
          ) : (
            <Link href={"/inbox?conversation=" + encodeURIComponent(r.id)}>
              {r.name}
            </Link>
          )}
          <small>{new Date(r.due).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone })}</small>
          </div>
          <button
            className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-accent"
            onClick={async () => {
              setError("");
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
        </li>
      ))}
    </DayList>
  );
}
