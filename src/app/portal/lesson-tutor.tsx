"use client";
import { useState, useEffect, useMemo } from "react";
import { Sparkles } from "lucide-react";
import { PortalForm } from "@/components/customer-portal/forms";
import { openRequest } from "./actions";
import { passages, timeLabel, type Passage } from "@/lib/academy-transcript";
import type { Lesson } from "@/lib/academy";
function FragmentLine({ id, item }: { id: string; item: Passage }) {
  return (
    <p style={{ overflowWrap: "anywhere" }}>
      {item.seconds !== null && (
        <button
          type="button"
          className="portal-inline"
          aria-label={"Ir ao trecho " + timeLabel(item.seconds)}
          onClick={() =>
            window.dispatchEvent(
              new CustomEvent("academy-seek", {
                detail: { id, seconds: item.seconds },
              }),
            )
          }
        >
          {timeLabel(item.seconds)}
        </button>
      )}{" "}
      {item.text}
    </p>
  );
}
export function LessonTutor({
  courseId,
  lesson,
  support,
}: {
  courseId: string;
  lesson: Lesson;
  support?: boolean;
}) {
  const [question, ask] = useState(""),
    [busy, wait] = useState(false),
    [answer, set] = useState(""),
    [excerpt, cite] = useState<Passage>(),
    [handoff, forward] = useState(false),
    [audio, speak] = useState(false),
    [error, warn] = useState("");
  const lines = useMemo(() => passages(lesson.transcript), [lesson.transcript]);
  useEffect(() => {
    if (!audio) return;
    const speech = new SpeechSynthesisUtterance(answer);
    speech.lang = "pt-BR";
    speech.onend = () => speak(false);
    speech.onerror = () => {
      speak(false);
      warn("A leitura em voz alta não está disponível.");
    };
    window.speechSynthesis.speak(speech);
    return () => {
      speech.onerror = null;
      speech.onend = null;
      window.speechSynthesis.cancel();
    };
  }, [audio, answer]);
  return (
    <>
      {lines.length > 0 && (
        <details className="ac-box">
          <summary className="cursor-pointer font-semibold">
            Transcrição da aula
          </summary>
          <div className="mt-3 max-h-60 space-y-2 overflow-auto text-sm">
            {lines.map((item, i) => (
              <FragmentLine key={i} id={lesson.id} item={item} />
            ))}
          </div>
        </details>
      )}
      <section className="ac-box ac-tutor">
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !question.trim()) return;
            speak(false);
            wait(true);
            set("");
            cite(undefined);
            warn("");
            try {
              const res = await fetch("/portal/api/tutor", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  courseId,
                  lessonId: lesson.id,
                  question: question.trim(),
                }),
              });
              const data = await res.json();
              if (res.ok) {
                set(data.answer);
                cite(data.excerpt);
              } else
                warn(
                  typeof data.error === "string"
                    ? data.error
                    : "Tutor indisponível.",
                );
            } catch {
              warn("Não foi possível consultar o tutor.");
            } finally {
              wait(false);
            }
          }}
        >
          <h2>
            <Sparkles /> Tutor de IA
          </h2>
          <label>
            Tire dúvidas sobre esta aula
            <textarea
              rows={3}
              maxLength={500}
              value={question}
              disabled={busy}
              placeholder="Qual é sua dúvida?"
              onChange={(e) => ask(e.target.value)}
            />
          </label>
          <small>Evite dados pessoais. Confira as respostas da IA.</small>
          <button className="portal-button" disabled={busy || !question.trim()}>
            {busy ? "Consultando…" : "Perguntar à IA"}
          </button>
        </form>
        {answer && (
          <div aria-live="polite" className="grid gap-2">
            <p className="whitespace-pre-wrap break-words">{answer}</p>
            {excerpt && (
              <details>
                <summary>Trecho usado na resposta</summary>
                <FragmentLine id={lesson.id} item={excerpt} />
              </details>
            )}
            <button
              type="button"
              className="portal-inline"
              onClick={() => {
                if (!window.speechSynthesis)
                  warn("Leitura indisponível neste navegador.");
                else speak(!audio);
              }}
            >
              {audio ? "Parar leitura" : "Ouvir resposta"}
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {support && (
          <>
            <button
              className="portal-inline"
              type="button"
              aria-expanded={handoff}
              onClick={() => forward(!handoff)}
            >
              {handoff ? "Cancelar solicitação" : "Falar com o suporte"}
            </button>
            {handoff && (
              <PortalForm action={openRequest} label="Enviar solicitação">
                <label>
                  Assunto
                  <input
                    name="title"
                    required
                    minLength={3}
                    maxLength={140}
                    defaultValue={("Dúvida na aula " + lesson.title).slice(
                      0,
                      140,
                    )}
                  />
                </label>
                <label>
                  Revise a mensagem para a equipe
                  <textarea
                    name="body"
                    required
                    rows={5}
                    maxLength={6000}
                    defaultValue={
                      lesson.module + " · " + lesson.title + "\n" + question
                    }
                  />
                </label>
              </PortalForm>
            )}
          </>
        )}
      </section>
    </>
  );
}
