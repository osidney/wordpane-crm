"use client";
import {
  useState,
  useEffect,
  useRef,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { Course, Certificate, StudentData } from "@/lib/academy";
import {
  GraduationCap,
  Route,
  Award,
  Check,
  LockKeyhole,
  ChevronDown,
} from "lucide-react";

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
      <a
        href={href}
        className="dp-qr"
        target="_blank"
        rel="noopener noreferrer"
      >
        <canvas ref={canvas} aria-hidden="true" />
        <span>
          Validar registro
          <br />
          {award.id}
        </span>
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
      {Array.from(names).map((name, index) => {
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
        const done = list.filter((c) => completed(data, c)).length;
        return (
          <details key={name} open={index === 0} className="ac-path">
            <summary>
              <span className="ac-symbol">
                <Route />
              </span>
              <span className="ac-path-name">
                <small>Trilha de aprendizagem</small>
                <strong>{name}</strong>
              </span>
              <span className="ac-path-progress">
                {done} de {list.length}{" "}
                {list.length === 1 ? "curso concluído" : "cursos concluídos"}
                <progress
                  value={done}
                  max={list.length}
                  aria-label={"Progresso de " + name}
                />
              </span>
              <ChevronDown />
            </summary>
            <ol>
              {list
                .sort((a, b) => depth(a) - depth(b))
                .map((c, i) => {
                  const award = data.certificates.find(
                    (a) => a.courseId === c.id,
                  );
                  const finished = completed(data, c);
                  const studied = data.progress.some(
                    (p) => p.courseId === c.id,
                  );
                  const step = c.prerequisite && byId.get(c.prerequisite);
                  return (
                    <li key={c.id}>
                      <span
                        className={"ac-step" + (finished ? " complete" : "")}
                      >
                        {finished ? (
                          <Check />
                        ) : !c.accessible ? (
                          <LockKeyhole />
                        ) : (
                          i + 1
                        )}
                      </span>
                      <div className="ac-path-name">
                        {c.accessible ? (
                          <a href={"/portal?guia=cursos&curso=" + c.id}>
                            {c.title}
                          </a>
                        ) : (
                          <strong>{c.title}</strong>
                        )}
                        <small>
                          {finished
                            ? "Concluído"
                            : !c.accessible
                              ? step && !completed(data, step)
                                ? "Pré-requisito · " + step.title
                                : "Requer matrícula"
                              : studied
                                ? "Em andamento"
                                : "Disponível"}{" "}
                          · {c.lessonCount}{" "}
                          {c.lessonCount === 1 ? "aula" : "aulas"} · {c.minutes}{" "}
                          min
                        </small>
                      </div>
                      {award ? (
                        <a
                          className="ac-open"
                          href={
                            "/portal?guia=cursos&vista=certificados&certificado=" +
                            award.id
                          }
                        >
                          <Award />
                          Ver certificado
                        </a>
                      ) : c.accessible ? (
                        <a
                          className="ac-open"
                          href={"/portal?guia=cursos&curso=" + c.id}
                        >
                          {finished
                            ? "Rever curso"
                            : studied
                              ? "Continuar"
                              : "Ver curso"}
                        </a>
                      ) : null}
                    </li>
                  );
                })}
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
