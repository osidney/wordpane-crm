"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Mic, Square, Sparkles, ArrowRight, Volume2 } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import type { Answer } from "@/server/intelligence/ask";

export function Assistant({ simulation }: { simulation: boolean }) {
  const [open, display] = useState(false);
  useEffect(() => {
    const show = () => {
      if (!document.querySelector("dialog[open]")) display(true);
    };
    function hotkey(e: KeyboardEvent) {
      if (
        !e.repeat &&
        e.altKey &&
        e.code === "KeyI" &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        show();
      }
    }
    window.addEventListener("wp:intelligence", show);
    window.addEventListener("keydown", hotkey);
    return () => {
      window.removeEventListener("wp:intelligence", show);
      window.removeEventListener("keydown", hotkey);
    };
  }, []);
  return open ? (
    <Ask close={() => display(false)} simulation={simulation} />
  ) : null;
}
function Ask({
  close,
  simulation,
}: {
  close: () => void;
  simulation: boolean;
}) {
  const [input, write] = useState(""),
    [ai, setUseModel] = useState(false),
    [reply, answer] = useState<Answer>(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [live, record] = useState(false),
    [clip, save] = useState<Blob>();
  const ref = useRef<MediaRecorder | null>(null),
    active = useRef(true),
    reading = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (ref.current) {
        ref.current.onstop = null;
        if (ref.current.state === "recording") ref.current.stop();
        ref.current.stream.getTracks().forEach((t) => t.stop());
      }
      if (reading.current) window.speechSynthesis?.cancel();
    };
  }, []);
  async function start() {
    if (busy || live) return;
    let stream: MediaStream | undefined;
    try {
      fail("");
      wait(true);
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!active.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      ref.current = recorder;
      const chunks: Blob[] = [];
      const timer = setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 45000);
      recorder.ondataavailable = (e) => chunks.push(e.data);
      recorder.onstop = () => {
        clearTimeout(timer);
        recorder.stream.getTracks().forEach((t) => t.stop());
        record(false);
        save(new Blob(chunks, { type: recorder.mimeType }));
      };
      recorder.start();
      record(true);
    } catch {
      stream?.getTracks().forEach((t) => t.stop());
      fail(
        "Microfone indisponível. Confira a permissão ou digite sua pergunta.",
      );
    } finally {
      wait(false);
    }
  }
  async function ask(audio = false) {
    const form = new FormData();
    if (audio && clip) form.set("audio", clip, "consulta");
    wait(true);
    fail("");
    answer(undefined);
    try {
      const r = await fetch("/api/intelligence/ask", {
        method: "POST",
        ...(audio
          ? { body: form }
          : {
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ question: input, ai }),
            }),
      });
      const data = await r.json();
      if (!r.ok) {
        fail(data.error?.message || "Não foi possível concluir a consulta.");
        return;
      }
      if (audio) {
        write(data.text);
        save(undefined);
      } else answer(data);
    } catch {
      fail("A consulta não foi concluída. Confira a conexão.");
    } finally {
      wait(false);
    }
  }
  function speak() {
    const synth = window.speechSynthesis;
    if (!reply || !synth) return;
    const voice = synth
      .getVoices()
      .find((v) => v.localService && v.lang.startsWith("pt"));
    if (!voice) {
      fail("Sem voz local em português disponível neste dispositivo.");
      return;
    }
    const speech = new SpeechSynthesisUtterance(
      [reply.text, ...reply.lines].join(". "),
    );
    speech.voice = voice;
    speech.lang = voice.lang;
    speech.onend = () => {
      reading.current = false;
    };
    if (reading.current) synth.cancel();
    reading.current = true;
    synth.speak(speech);
  }
  return (
    <CrmDialog
      icon={Sparkles}
      title="Perguntar ao CRM"
      description="Consulte a operação sem alterar registros."
      onClose={close}
    >
      <form
        className="grid min-w-0 gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim().length >= 2 && !busy && !live && !clip) void ask();
        }}
      >
        <textarea
          aria-label="Pergunta"
          data-dialog-autofocus
          className="w-full rounded-xl border bg-background p-3 text-base"
          rows={3}
          maxLength={400}
          placeholder="Quanto vendemos esta semana?"
          disabled={busy || live}
          value={input}
          onChange={(e) => {
            write(e.target.value);
            answer(undefined);
          }}
        />
        <div className="flex flex-wrap gap-2">
          {[
            "Quanto vendemos esta semana?",
            "O que fazer hoje?",
            "Quais as metas?",
            "Agenda de amanhã",
          ].map((text) => (
            <Button
              key={text}
              type="button"
              disabled={busy || live}
              size="sm"
              variant="outline"
              className="h-auto whitespace-normal"
              onClick={() => {
                write(text);
                answer(undefined);
              }}
            >
              {text}
            </Button>
          ))}
        </div>
        {simulation ? (
          <p className="text-xs text-text-2">
            Simulador local · consultas por texto. O envio à IA e a transcrição
            externa estão bloqueados.
          </p>
        ) : (
          <>
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={ai}
                onChange={(e) => setUseModel(e.target.checked)}
              />
              Usar o provedor de IA configurado para interpretar a pergunta
            </label>
            <p className="text-xs text-text-2">
              Grave até 45 segundos. O áudio só sai do dispositivo ao escolher
              Transcrever. O provedor pode cobrar pelo uso.
            </p>
          </>
        )}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {!simulation &&
            (clip ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => save(undefined)}
                >
                  Descartar áudio
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(true)}
                >
                  Transcrever
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => (live ? ref.current?.stop() : void start())}
              >
                {live ? (
                  <>
                    <Square size={15} />
                    Parar gravação
                  </>
                ) : (
                  <>
                    <Mic size={15} />
                    Gravar
                  </>
                )}
              </Button>
            ))}
          <Button
            type="submit"
            disabled={busy || live || !!clip || input.trim().length < 2}
          >
            {busy ? "Aguarde…" : "Consultar"}
            <ArrowRight size={15} />
          </Button>
        </div>
        {error && <p role="alert">{error}</p>}
        {reply && (
          <section
            aria-live="polite"
            className="grid gap-3 rounded-xl border bg-subtle p-4 [overflow-wrap:anywhere]"
          >
            <strong>{reply.text}</strong>
            {reply.lines.length > 0 && (
              <ul className="grid gap-2 text-sm">
                {reply.lines.map((text, i) => (
                  <li key={i}>{text}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                className="font-semibold text-brand-text underline"
                href={reply.href}
                onClick={close}
              >
                {reply.label} →
              </Link>
              {typeof window !== "undefined" && window.speechSynthesis && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={speak}
                >
                  <Volume2 size={15} />
                  Ouvir
                </Button>
              )}
            </div>
          </section>
        )}
      </form>
    </CrmDialog>
  );
}
