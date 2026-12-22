"use client";
import {
  useState,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Course, Certificate, StudentData } from "@/lib/academy";
import { GraduationCap, Route } from "lucide-react";

export function AwardCode({ award }: { award: Certificate }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const href = "/portal/certificado/" + award.id;
  useEffect(() => {
    void import("qrcode")
      .then(({ toCanvas }) =>
        canvas.current
          ? toCanvas(canvas.current, new URL(href, location.href).href, {
              width: 132,
              margin: 3,
            })
          : undefined,
      )
      .catch(() => {});
  }, [href]);
  return (
    <>
      {award.statement && <p>{award.statement}</p>}
      {award.signature && <strong>{award.signature}</strong>}
      <a
        href={href}
        className="grid justify-items-center gap-1 [overflow-wrap:anywhere]"
        target="_blank"
        rel="noopener noreferrer"
      >
        <canvas ref={canvas} aria-hidden="true" />
        <small>Validar registro · {award.id}</small>
      </a>
    </>
  );
}
function completed(data: StudentData, c: Course) {
  const exam = data.exams?.[c.id];
  return (
    c.lessons.length > 0 &&
    c.lessons.every((l) =>
      data.progress.some(
        (p) => p.courseId === c.id && p.lessonId === l.id && p.done,
      ),
    ) &&
    (!exam || exam.scores.some((s) => s >= exam.minimum))
  );
}
export function LearningPaths({ data }: { data: StudentData }) {
  const names = new Set(
    data.courses
      .map((c) => c.path || (c.prerequisite ? "Outros percursos" : ""))
      .filter(Boolean),
  );
  return (
    <>
      {Array.from(names).map((name) => {
        const list = data.courses.filter(
          (c) =>
            (c.path || (c.prerequisite ? "Outros percursos" : "")) === name,
        );
        const byId = new Map(data.courses.map((c) => [c.id, c]));
        function depth(c: Course) {
          let n = 0;
          while (c.prerequisite && n < byId.size) {
            const p = byId.get(c.prerequisite);
            if (!p) break;
            c = p;
            n++;
          }
          return n;
        }
        return (
          <details key={name} className="ac-box">
            <summary className="cursor-pointer font-semibold">
              <Route className="inline" /> Trilha · {name} ·{" "}
              {list.filter((c) => completed(data, c)).length}/{list.length}
            </summary>
            <ol className="mt-3 grid gap-2">
              {list
                .sort((a, b) => depth(a) - depth(b))
                .map((c, i) => (
                  <li key={c.id} className="ac-row">
                    {c.accessible ? (
                      <a
                        className="underline"
                        href={"/portal?guia=cursos&curso=" + c.id}
                      >
                        {i + 1}. {c.title}
                      </a>
                    ) : (
                      <strong>
                        {i + 1}. {c.title}
                      </strong>
                    )}
                    <small>
                      {completed(data, c)
                        ? "Concluído"
                        : c.accessible
                          ? "Disponível"
                          : c.prerequisite
                            ? "Requer acesso e conclusão de " +
                              (byId.get(c.prerequisite)?.title ??
                                "curso anterior")
                            : "Requer matrícula"}
                    </small>
                  </li>
                ))}
            </ol>
          </details>
        );
      })}
    </>
  );
}
export function ExamPanel({
  course,
  data,
  update,
}: {
  course: Course;
  data: StudentData;
  update: Dispatch<SetStateAction<StudentData | undefined>>;
}) {
  const exam = data.exams?.[course.id];
  const [busy, start] = useState(false),
    [error, warn] = useState("");
  if (!exam) return null;
  const passed = exam.scores.some((s) => s >= exam.minimum);
  const ready = course.lessons.every((l) =>
    data.progress.some(
      (p) => p.courseId === course.id && p.lessonId === l.id && p.done,
    ),
  );
  return (
    <section className="ac-box ac-stack">
      <h3 className="flex items-center gap-2">
        <GraduationCap /> Prova final
      </h3>
      <small>
        Mínimo de {exam.minimum}% · {exam.scores.length}/{exam.limit} tentativas
        usadas
      </small>
      {exam.scores.length > 0 && (
        <strong role="status">
          Notas · {exam.scores.map((s) => s + "%").join(", ")} ·{" "}
          {passed ? "Aprovado" : "Ainda não aprovado"}
        </strong>
      )}
      {!ready ? (
        <p>Conclua as aulas para fazer a prova.</p>
      ) : passed ? (
        <p>Você concluiu o curso.</p>
      ) : exam.scores.length >= exam.limit ? (
        <p>Tentativas esgotadas. Fale com a equipe.</p>
      ) : (
        <form
          key={exam.revision + exam.scores.length}
          className="ac-stack"
          onSubmit={async (ev) => {
            ev.preventDefault();
            if (busy) return;
            const fields = new FormData(ev.currentTarget);
            start(true);
            warn("");
            try {
              const r = await fetch("/portal/api/prova", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  courseId: course.id,
                  revision: exam.revision,
                  answers: exam.questions.map((_, i) =>
                    Number(fields.get(String(i))),
                  ),
                }),
              });
              if (!r.ok) throw Error();
              update(await r.json());
            } catch {
              warn(
                "Não foi possível confirmar sua nota. Atualize a página antes de tentar novamente.",
              );
            } finally {
              start(false);
            }
          }}
        >
          {exam.questions.map((q, i) => (
            <fieldset key={i} className="grid gap-2">
              <legend className="mb-2 font-semibold">
                {i + 1}. {q.text}
              </legend>
              {q.options.map((o, j) => (
                <label key={j} className="flex items-center gap-2">
                  <input
                    type="radio"
                    required
                    name={String(i)}
                    value={j}
                    disabled={busy}
                  />
                  {o}
                </label>
              ))}
            </fieldset>
          ))}
          <button disabled={busy} className="portal-button">
            {busy ? "Corrigindo…" : "Enviar prova"}
          </button>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </section>
  );
}
