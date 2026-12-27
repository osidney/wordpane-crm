"use client";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { ArrowRight, CheckCircle2, GripVertical, Plus } from "lucide-react";
import type { Visitor } from "@/lib/form-studio";
import { trafficSource } from "@/lib/form-traffic";
import "./studio.css";

function mask(k: string, value: string) {
  const digits = value.replace(/\D/g, "");
  if (k === "phone" && digits.length <= 11)
    return digits
      .replace(/^(\d{2})(\d)/, "($1) $2")
      .replace(/(\d{4,5})(\d{4})$/, "$1-$2");
  if (k === "cpfCnpj")
    return digits.length <= 11
      ? digits
          .replace(/^(\d{3})(\d)/, "$1.$2")
          .replace(/(\d{3})(\d)/, "$1.$2")
          .replace(/(\d{3})(\d{1,2})$/, "$1-$2")
      : digits
          .slice(0, 14)
          .replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d*)/, "$1.$2.$3/$4-$5");
  if (k === "phone") return digits.slice(0, 15);
  return value;
}
type Edit = {
  active: string;
  choose: (id: string) => void;
  drag: (k: string) => void;
  drop: (k: string) => void;
  pick: () => void;
};
export function Paper({
  design: d,
  id,
  version,
  edit,
}: {
  design: Visitor;
  id?: string;
  version?: number | null;
  edit?: Edit;
}) {
  const [message, set] = useState(""),
    [busy, wait] = useState(false),
    [result, done] = useState<{
      success: string;
      whatsapp?: string;
      greeting?: string;
    }>();
  const seen = useRef("");
  useEffect(() => {
    const key = id + "/" + version;
    if (id && seen.current !== key) {
      seen.current = key;
      const params = new URLSearchParams(location.search);
      const signals = Object.fromEntries([...params.keys()].map(k => [k,params.get(k) || ""]));
      void fetch("/api/f/" + id + "?view", {
        method: "POST",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: {
          "X-Form-Source": trafficSource(signals),
          ...(version ? { "X-Form-Version": String(version) } : {}),
        },
      }).catch(() => {});
    }
  }, [id, version]);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (edit || busy) return;
    if (!id) {
      set("Prévia validada. Nenhum dado foi enviado.");
      return;
    }
    wait(true);
    set("");
    const answers = Object.fromEntries(new FormData(e.currentTarget));
    const url = new URL(location.href);
    for (const k of [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_content",
      "utm_term",
      "ad_group_id",
      "audience_name",
      "gclid",
      "gbraid",
      "wbraid","ttclid","msclkid","li_fat_id","twclid","epik","oppref",
      "fbc",
      "fbclid",
    ])
      answers[k] = url.searchParams.get(k) || "";
    answers.page_url = url.origin + url.pathname;
    try {
      const r = await fetch("/api/f/" + id, {
        method: "POST",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: {
          "Content-Type": "application/json",
          ...(version ? { "X-Form-Version": String(version) } : {}),
        },
        body: JSON.stringify(answers),
      });
      if (r.status === 429)
        return set("Aguarde um minuto antes de enviar novamente.");
      if (r.status === 404) return set("Este formulário foi pausado.");
      const res = await r.json();
      if (r.ok) done(res);
      else set(res.error?.message || "Confira os dados.");
    } catch {
      set("Falha ao enviar. Confira a conexão e tente novamente.");
    } finally {
      wait(false);
    }
  }
  const rgb =
    d.color
      .slice(1)
      .match(/../g)
      ?.map((v) => parseInt(v, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) ||
    [];
  return (
    <form className="wp-paper" onSubmit={send}>
      {result ? (
        <>
          <CheckCircle2 color={d.color} />
          <h2>{result.success}</h2>
          {result.whatsapp && (
            <a
              href={
                "https://wa.me/" +
                result.whatsapp +
                "?text=" +
                encodeURIComponent(result.greeting || "")
              }
              target="_blank"
              rel="noreferrer"
            >
              Continuar no WhatsApp →
            </a>
          )}
        </>
      ) : (
        <>
          <div>
            <h2>{d.title}</h2>
            <p>{d.intro}</p>
          </div>
          <input hidden tabIndex={-1} autoComplete="off" name="trap" />
          {d.fields.map((x) => {
            const props = {
              name: x.id,
              required: x.required,
              placeholder: x.hint,
              id: "f-" + x.id,
            };
            const options = x.choices
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean);
            return (
              <div
                key={x.id}
                className={
                  edit
                    ? "wf-pick " + (x.id === edit.active ? "chosen" : "")
                    : ""
                }
                draggable={!!edit}
                onDragStart={() => edit?.drag(x.id)}
                onDragOver={(e) => edit && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  edit?.drop(x.id);
                }}
                onClick={() => edit?.choose(x.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") edit?.choose(x.id);
                }}
                tabIndex={edit ? 0 : undefined}
              >
                <div inert={!!edit}>
                  <label htmlFor={props.id}>
                    {edit && <GripVertical size={14} />}
                    {x.kind === "accept" && (
                      <input {...props} type="checkbox" value="Sim" />
                    )}
                    {x.label}
                    {x.required && <b> *</b>}
                  </label>
                  {x.kind === "accept" ? null : x.kind === "message" ? (
                    <textarea {...props} rows={3} />
                  ) : x.kind === "select" ? (
                    <select {...props}>
                      <option value="">Selecione uma opção</option>
                      {options.map((o, i) => (
                        <option key={i}>{o}</option>
                      ))}
                    </select>
                  ) : x.kind === "radio" ? (
                    options.map((o, i) => (
                      <label key={i}>
                        <input
                          name={x.id}
                          type="radio"
                          value={o}
                          required={x.required}
                        />
                        {o}
                      </label>
                    ))
                  ) : (
                    <input
                      {...props}
                      type={
                        x.kind === "phone"
                          ? "tel"
                          : ["email", "date"].includes(x.kind)
                            ? x.kind
                            : "text"
                      }
                      onChange={(e) => {
                        e.target.value = mask(x.kind, e.target.value);
                      }}
                    />
                  )}
                </div>
              </div>
            );
          })}
          {edit && (
            <button
              className="wf-add"
              type="button"
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => edit.drop("")}
              onClick={edit.pick}
            >
              <Plus />
              Adicionar campo
            </button>
          )}
          <button
            type={edit ? "button" : "submit"}
            style={{
              background: d.color,
              color:
                rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722 > 0.179
                  ? "#121212"
                  : "white",
            }}
            disabled={busy}
          >
            {busy ? "Enviando…" : d.button}
            <ArrowRight />
          </button>
          {message && <p role="status">{message}</p>}
        </>
      )}
    </form>
  );
}
