import {
  CertificatePaper,
  defaultDesign,
} from "@/components/academy/certificate";
import { GraduationCap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, field, stack, row, muted } from "./shared";
import type { Course, Exam } from "@/lib/academy";

const blank = () => ({ text: "", options: ["", ""], correct: 0 });
export function ExamEditor({
  course: c,
  courses,
  set,
}: {
  course: Course;
  courses: Course[];
  set: (c: Course) => void;
}) {
  const e = c.exam;
  const change = (exam?: Exam) => set({ ...c, exam });
  function question(i: number, patch: Partial<Exam["questions"][number]>) {
    if (e)
      change({
        ...e,
        questions: e.questions.map((q, j) =>
          i === j ? { ...q, ...patch } : q,
        ),
      });
  }
  return (
    <Panel title="Trilha e avaliação" icon={GraduationCap}>
      <label>
        Nome da trilha
        <input
          className={field}
          list="academy-paths"
          maxLength={100}
          value={c.path ?? ""}
          placeholder="Ex. Primeiros passos"
          onChange={(ev) => set({ ...c, path: ev.target.value })}
        />
      </label>
      <datalist id="academy-paths">
        {Array.from(new Set(courses.map((a) => a.path).filter(Boolean))).map(
          (path) => (
            <option value={path} key={path} />
          ),
        )}
      </datalist>
      <label>
        Concluir antes de acessar
        <select
          className={field}
          value={c.prerequisite ?? ""}
          onChange={(ev) => set({ ...c, prerequisite: ev.target.value })}
        >
          <option value="">Sem pré-requisito</option>
          {courses
            .filter((a) => a.id !== c.id)
            .map((a) => (
              <option value={a.id} key={a.id}>
                {a.title}
                {!a.published ? " · Rascunho" : ""}
              </option>
            ))}
        </select>
      </label>
      {c.prerequisite && (
        <p className={muted}>
          Libere também o curso anterior para os alunos. A conclusão exige todas
          as aulas e aprovação quando houver prova.
        </p>
      )}
      <label className="flex items-center gap-2 font-semibold">
        <input
          type="checkbox"
          checked={!!e}
          onChange={(ev) =>
            change(
              ev.target.checked
                ? { questions: [blank()], minimum: 70, limit: 3 }
                : undefined,
            )
          }
        />{" "}
        Exigir prova final
      </label>
      {e && (
        <>
          <p className={muted}>
            Alterar a prova reinicia as tentativas e exige nova aprovação.
            Certificados anteriores são preservados.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label>
              Nota mínima (%)
              <input
                className={field}
                type="number"
                min={1}
                max={100}
                required
                value={e.minimum || ""}
                onChange={(ev) =>
                  change({ ...e, minimum: Number(ev.target.value) })
                }
              />
            </label>
            <label>
              Tentativas
              <input
                className={field}
                type="number"
                min={1}
                max={10}
                required
                value={e.limit || ""}
                onChange={(ev) =>
                  change({ ...e, limit: Number(ev.target.value) })
                }
              />
            </label>
          </div>
          {e.questions.map((q, i) => (
            <fieldset key={i} className={stack + " rounded-xl border p-3"}>
              <legend className="font-semibold">Questão {i + 1}</legend>
              <label>
                Enunciado
                <textarea
                  className={field}
                  required
                  maxLength={500}
                  value={q.text}
                  onChange={(ev) => question(i, { text: ev.target.value })}
                />
              </label>
              <p className={muted}>Marque a alternativa correta.</p>
              {q.options.map((v, j) => (
                <div className="flex items-center gap-2" key={j}>
                  <input
                    type="radio"
                    name={"correct" + i}
                    checked={q.correct === j}
                    aria-label={"Alternativa correta " + (j + 1)}
                    onChange={() => question(i, { correct: j })}
                  />
                  <input
                    required
                    className={field}
                    maxLength={250}
                    value={v}
                    aria-label={"Alternativa " + (j + 1)}
                    placeholder={"Alternativa " + (j + 1)}
                    onChange={(ev) =>
                      question(i, {
                        options: q.options.map((v, k) =>
                          j === k ? ev.target.value : v,
                        ),
                      })
                    }
                  />
                </div>
              ))}
              <div className={row}>
                {q.options.length < 6 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => question(i, { options: [...q.options, ""] })}
                  >
                    + Alternativa
                  </Button>
                )}
                {q.options.length > 2 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      question(i, {
                        options: q.options.slice(0, -1),
                        correct: Math.min(q.correct, q.options.length - 2),
                      })
                    }
                  >
                    Remover última opção
                  </Button>
                )}
                {e.questions.length > 1 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      change({
                        ...e,
                        questions: e.questions.filter((_, j) => i !== j),
                      })
                    }
                  >
                    Remover questão
                  </Button>
                )}
              </div>
            </fieldset>
          ))}
          {e.questions.length < 30 && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                change({ ...e, questions: [...e.questions, blank()] })
              }
            >
              + Questão
            </Button>
          )}
        </>
      )}
    </Panel>
  );
}

export function CertificateEditor({
  course: c,
  set,
}: {
  course: Course;
  set: (c: Course) => void;
}) {
  const design = c.design ?? defaultDesign;
  const customize = (patch: Partial<typeof design>) =>
    set({ ...c, design: { ...design, ...patch } });
  return (
    <>
      {c.certificate && (
        <>
          <div className="border-t pt-4">
            <h3 className="font-bold">Modelo do certificado</h3>
            <p className={muted}>A personalização vale para novas emissões.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-0 flex-1">
              Estilo
              <select
                className={field}
                aria-label="Estilo do certificado"
                value={design.style}
                onChange={(e) =>
                  customize({
                    style: e.target.value === "modern" ? "modern" : "classic",
                  })
                }
              >
                <option value="classic">Clássico</option>
                <option value="modern">Moderno</option>
              </select>
            </label>
            <label>
              Cor de destaque
              <input
                type="color"
                className="mt-1 block h-10 w-20 cursor-pointer rounded-lg border p-1"
                value={design.color}
                onChange={(e) => customize({ color: e.target.value })}
              />
            </label>
          </div>
          <label>
            Instituição
            <input
              className={field}
              maxLength={80}
              placeholder="Usar a marca do CRM"
              value={design.issuer}
              onChange={(e) => customize({ issuer: e.target.value })}
            />
          </label>
          <label>
            Título do certificado
            <input
              className={field}
              maxLength={60}
              placeholder="Certificado de conclusão"
              value={design.heading}
              onChange={(e) => customize({ heading: e.target.value })}
            />
          </label>
          <label>
            Mensagem do certificado
            <textarea
              className={field}
              maxLength={300}
              value={c.statement ?? ""}
              onChange={(ev) => set({ ...c, statement: ev.target.value })}
            />
          </label>
          <label>
            Assinatura impressa
            <input
              className={field}
              maxLength={100}
              value={c.signature ?? ""}
              placeholder="Nome e cargo"
              onChange={(ev) => set({ ...c, signature: ev.target.value })}
            />
          </label>
          <CertificatePaper
            brand="Sua marca"
            award={{
              ...c,
              courseId: c.id,
              student: "Nome do aluno",
              title: c.title || "Título do curso",
              issuedAt: new Date().toISOString(),
              minutes: c.lessons.reduce((a, l) => a + l.minutes, 0),
            }}
          />
        </>
      )}
    </>
  );
}
