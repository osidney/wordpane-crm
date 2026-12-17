"use client";
import { useState } from "react";
import type { BusinessOption } from "@/lib/business-operation";
import { Button } from "@/components/ui/button";

export function BusinessApproval({
  thread,
  turn,
  option,
  done,
}: {
  thread: string;
  turn: string;
  option: BusinessOption;
  done: (message: string) => void;
}) {
  const [step, set] = useState<"closed" | "edit" | "review" | "busy">("closed");
  const [text, write] = useState(""),
    [day, date] = useState(""),
    [price, amount] = useState(""),
    [error, warn] = useState("");
  const cents = Math.round(Number(price.replace(",", ".")) * 100);
  const valid =
    (!option.text || !!text.trim()) &&
    (!option.day || !!day) &&
    (!option.price ||
      (/^\d{1,8}([.,]\d{1,2})?$/.test(price) &&
        cents > 0 &&
        cents <= 2147483647));
  const input = "block w-full min-w-0 rounded-lg border bg-background p-2";
  if (step === "closed")
    return (
      <Button
        size="sm"
        type="button"
        variant="outline"
        onClick={() => set(option.text || option.day ? "edit" : "review")}
      >
        {option.label}
      </Button>
    );
  async function confirm() {
    set("busy");
    warn("");
    try {
      const res = await fetch("/api/inbox/agent-business", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          turn,
          thread,
          confirm: true,
          token: option.token,
          text,
          day,
          unitCents: cents,
        }),
      });
      const data = await res.json();
      if (res.status === 422) {
        warn(data.error.message);
        set("edit");
        return;
      }
      done(
        res.ok
          ? data.notice + " Nenhuma resposta enviada."
          : data.error.message,
      );
    } catch {
      done("Não foi possível confirmar. Confira o módulo antes de repetir.");
    }
  }
  return (
    <div className="grid min-w-0 gap-2 rounded-lg bg-subtle p-2">
      <strong>{option.label}</strong>
      {step === "edit" ? (
        <>
          {option.text && (
            <label>
              {option.text}
              <input
                className={input}
                value={text}
                maxLength={140}
                onChange={(e) => write(e.target.value)}
              />
            </label>
          )}
          {option.day && (
            <label>
              {option.day}
              <input
                className={input}
                value={day}
                type="date"
                onChange={(e) => date(e.target.value)}
              />
            </label>
          )}
          {option.price && (
            <label>
              Valor de 1 unidade em reais · Pix
              <input
                className={input}
                value={price}
                inputMode="decimal"
                placeholder="0,00"
                onChange={(e) => amount(e.target.value)}
              />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
        </>
      ) : (
        <>
          {text && <span className="break-words">{text}</span>}
          {day && (
            <span>
              {option.day} · {day.split("-").reverse().join("/")}
            </span>
          )}
          {price && (
            <span>
              1 unidade · Pix ·{" "}
              {(cents / 100).toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
              })}
            </span>
          )}
          <p>
            Confirmar encerra esta sugestão sem enviar a resposta ou executar o
            plano da IA.
          </p>
        </>
      )}
      <div className="flex flex-wrap justify-end gap-1">
        <Button
          size="sm"
          type="button"
          variant="outline"
          disabled={step === "busy"}
          onClick={() =>
            set(
              step === "review" && (option.text || option.day)
                ? "edit"
                : "closed",
            )
          }
        >
          {step === "review" && (option.text || option.day)
            ? "Editar"
            : "Cancelar"}
        </Button>
        <Button
          size="sm"
          type="button"
          disabled={!valid || step === "busy"}
          onClick={() => (step === "edit" ? set("review") : void confirm())}
        >
          {step === "edit"
            ? "Revisar"
            : step === "busy"
              ? "Registrando…"
              : "Confirmar"}
        </Button>
      </div>
    </div>
  );
}
