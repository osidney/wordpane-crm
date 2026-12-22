import { CertificateEditor, ExamEditor } from "./exam-editor";
import { LessonAssistant } from "./lesson-assistant";
import { askCrm } from "@/components/ui/ask-crm";
import { useState, useEffect, type RefObject } from "react";
import {
  Award,
  ArrowDown,
  ArrowUp,
  BookOpen,
  FileText,
  ImageIcon,
  KeyRound,
  Save,
  Pencil,
  Plus,
  Trash2,
  Video,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { useDraftGuard } from "@/components/ui/use-draft-guard";
import type { Course, Lesson } from "@/lib/academy";
import { academyVideo } from "@/lib/academy-video";
import { Panel, field, muted, row, split, stack, type Props } from "./shared";

const blank: Course = {
  id: "",
  title: "",
  description: "",
  category: "",
  cover: "",
  instructor: "",
  published: false,
  certificate: true,
  lessons: [],
  updatedAt: "",
};
export function Editor({
  course,
  data,
  select,
  saved,
  mutate,
  access,
  guard,
}: Props & {
  course?: Course;
  select: (c: Course) => void;
  saved: (c: Course) => void;
  guard: RefObject<() => Promise<boolean>>;
  access: () => void;
}) {
  const [c, set] = useState(course ?? blank);
  const [editing, edit] = useState<Lesson>();
  const { mayLeave } = useDraftGuard(JSON.stringify({ ...c, updatedAt: "" }));
  useEffect(() => {
    guard.current = mayLeave;
  }, [guard, mayLeave]);
  const list = c.lessons;
  function reorder(a: number, b: number) {
    if (a < 0 || b < 0 || a >= list.length || b >= list.length) return;
    const lessons = list.slice();
    lessons.splice(b, 0, ...lessons.splice(a, 1));
    set({ ...c, lessons });
  }
  function update(l: Lesson) {
    set({
      ...c,
      lessons: list.some((v) => v.id === l.id)
        ? list.map((v) => (v.id === l.id ? l : v))
        : [...list, l],
    });
    edit(undefined);
  }
  return (
    <div className={stack}>
      <div className={row}>
        <label className="min-w-0 max-w-full font-semibold">
          Selecionar curso
          <select
            className={field + " max-w-lg"}
            value={c.id}
            onChange={(e) => {
              const next = data.courses.find((i) => i.id === e.target.value);
              if (next) select(next);
            }}
          >
            {!c.id && <option value="">Novo curso</option>}
            {data.courses.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title} · {item.published ? "Publicado" : "Rascunho"}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" form="course-save">
          <Save size={16} />
          {c.published ? "Salvar e publicar" : "Salvar rascunho"}
        </Button>
      </div>
      <form
        className={split}
        id="course-save"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            course?.published &&
            !c.published &&
            !(await askCrm({
              title: "Retirar curso do portal?",
              message:
                "Os alunos perderão o acesso até que o curso seja publicado novamente.",
              confirmLabel: "Retirar do portal",
              tone: "warning",
              subject: c.title,
            }))
          )
            return;
          const d = await mutate({ action: "save", course: c });
          const result = d?.courses.find((item) =>
            c.id
              ? item.id === c.id
              : !data.courses.some((old) => old.id === item.id),
          );
          if (result) {
            set(result);
            saved(result);
          }
        }}
      >
        <div className={stack}>
          <Panel title="Informações do curso" icon={FileText}>
            <label>
              Título
              <input
                className={field}
                required
                maxLength={160}
                value={c.title}
                onChange={(e) => set({ ...c, title: e.target.value })}
              />
            </label>
            <label>
              Descrição
              <textarea
                className={field}
                rows={4}
                maxLength={10000}
                value={c.description}
                onChange={(e) => set({ ...c, description: e.target.value })}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Categoria
                <input
                  className={field}
                  maxLength={160}
                  value={c.category}
                  onChange={(e) => set({ ...c, category: e.target.value })}
                />
              </label>
              <label>
                Instrutor
                <input
                  className={field}
                  maxLength={160}
                  value={c.instructor}
                  onChange={(e) => set({ ...c, instructor: e.target.value })}
                />
              </label>
            </div>
          </Panel>
          <Panel
            title="Conteúdo do curso"
            icon={BookOpen}
            action={
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={list.length >= 200}
                onClick={() =>
                  edit({
                    id: crypto.randomUUID(),
                    module: list.at(-1)?.module || "Primeiros passos",
                    title: "",
                    description: "",
                    url: "",
                    minutes: 5,
                    materials: [],
                  })
                }
              >
                <Plus size={16} />
                Adicionar aula
              </Button>
            }
          >
            <p className={muted}>
              Arraste ou use as setas para ordenar as aulas. Salve o curso para
              aplicar as mudanças.
            </p>
            {list.map((l, i) => (
              <div
                key={l.id}
                draggable
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/x-lesson", l.id)
                }
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  reorder(
                    list.findIndex(
                      (x) =>
                        x.id === e.dataTransfer.getData("application/x-lesson"),
                    ),
                    i,
                  );
                }}
              >
                {list[i - 1]?.module !== l.module && (
                  <h3 className="mb-2 rounded-lg bg-subtle p-2 font-bold">
                    {l.module}
                  </h3>
                )}
                <div className={row}>
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left font-semibold hover:text-brand-text"
                    onClick={() => edit(l)}
                  >
                    {i + 1}. {l.title}
                    <span className="block text-xs font-normal text-text-2">
                      {l.minutes} min
                    </span>
                  </button>
                  <div className="flex flex-wrap">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={"Subir " + l.title}
                      disabled={!i}
                      onClick={() => reorder(i, i - 1)}
                    >
                      <ArrowUp size={16} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={"Descer " + l.title}
                      disabled={i === list.length - 1}
                      onClick={() => reorder(i, i + 1)}
                    >
                      <ArrowDown size={16} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={"Editar " + l.title}
                      onClick={() => edit(l)}
                    >
                      <Pencil size={16} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={"Remover " + l.title}
                      onClick={async () => {
                        if (
                          await askCrm({
                            title: "Remover aula?",
                            message:
                              "A aula sairá deste curso quando você salvar as alterações.",
                            confirmLabel: "Remover aula",
                            tone: "danger",
                            subject: l.title,
                          })
                        )
                          set({
                            ...c,
                            lessons: list.filter((x) => x.id !== l.id),
                          });
                      }}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </Panel>
        </div>
        <div className={stack}>
          <Panel icon={ImageIcon} title="Capa do curso">
            <div
              className="flex aspect-video items-end rounded-xl bg-primary bg-cover bg-center p-4 text-xl font-bold text-primary-foreground"
              style={
                /^https:\/\//i.test(c.cover)
                  ? {
                      backgroundImage:
                        "linear-gradient(transparent,#000a),url(" +
                        JSON.stringify(c.cover) +
                        ")",
                      color: "white",
                    }
                  : {}
              }
            >
              {c.title || "Novo curso"}
            </div>
            <label>
              URL da imagem
              <input
                type="url"
                pattern="https://.+"
                placeholder="https://…"
                maxLength={2048}
                className={field}
                value={c.cover}
                onChange={(e) => set({ ...c, cover: e.target.value })}
              />
            </label>
          </Panel>
          <Panel title="Acesso ao curso" icon={KeyRound}>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={c.published}
                onChange={(e) => set({ ...c, published: e.target.checked })}
              />
              Publicar no catálogo
            </label>
            <p className={muted}>
              Somente alunos com acesso liberado poderão assistir.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={access}
              disabled={!c.id}
            >
              Configurar liberação
            </Button>
          </Panel>
          <ExamEditor course={c} courses={data.courses} set={set} />
          <Panel title="Certificado" icon={Award}>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={c.certificate}
                onChange={(e) => set({ ...c, certificate: e.target.checked })}
              />
              Emitir ao concluir o curso{c.exam ? " e passar na prova" : ""}
            </label>
            <CertificateEditor course={c} set={set} />
          </Panel>
        </div>
      </form>
      {editing && (
        <LessonDialog
          initial={editing}
          modules={[...new Set(list.map((l) => l.module))]}
          save={update}
          close={() => edit(undefined)}
        />
      )}
    </div>
  );
}

function LessonDialog({
  initial,
  modules,
  save,
  close,
}: {
  initial: Lesson;
  modules: string[];
  save: (l: Lesson) => void;
  close: () => void;
}) {
  const [l, set] = useState(initial);
  const [preview, show] = useState(false);
  const { mayLeave } = useDraftGuard(
    JSON.stringify(l),
    l.title.trim() || "Nova aula",
  );
  const video = academyVideo(l.url);
  return (
    <CrmDialog
      title="Aula do curso"
      icon={Video}
      onClose={async () => {
        if (await mayLeave()) close();
      }}
      footer={
        <Button form="lesson-save" type="submit" disabled={!video}>
          Aplicar ao curso
        </Button>
      }
    >
      <form
        id="lesson-save"
        className={stack}
        onSubmit={(e) => {
          e.preventDefault();
          if (video) save(l);
        }}
      >
        <label>
          Título da aula
          <input
            className={field}
            required
            maxLength={160}
            value={l.title}
            onChange={(e) => set({ ...l, title: e.target.value })}
          />
        </label>
        <label>
          Módulo
          <input
            className={field}
            list="course-modules"
            required
            maxLength={160}
            value={l.module}
            onChange={(e) => set({ ...l, module: e.target.value })}
          />
        </label>
        <datalist id="course-modules">
          {modules.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <label>
          Duração em minutos
          <input
            className={field}
            required
            type="number"
            min={0}
            max={1440}
            value={l.minutes}
            onChange={(e) => set({ ...l, minutes: Number(e.target.value) })}
          />
        </label>
        <label>
          Link do vídeo
          <input
            className={field}
            type="url"
            required
            maxLength={2048}
            value={l.url}
            onChange={(e) => {
              show(false);
              set({ ...l, url: e.target.value });
            }}
          />
        </label>
        {video ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => show(!preview)}
          >
            {preview ? "Ocultar prévia" : "Visualizar vídeo"} · {video.provider}
          </Button>
        ) : (
          <p className={muted}>
            Use um link HTTPS válido do YouTube, Vimeo, Bunny Stream, Cloudflare
            Stream ou MP4.
          </p>
        )}
        {preview &&
          video &&
          (video.kind === "iframe" ? (
            <iframe
              title="Prévia do vídeo"
              allowFullScreen
              className="aspect-video w-full"
              src={video.src}
            />
          ) : (
            <video controls className="w-full" src={video.src} />
          ))}
        <label>
          Descrição e conteúdo de apoio
          <textarea
            className={field}
            maxLength={10000}
            value={l.description}
            onChange={(e) => set({ ...l, description: e.target.value })}
          />
        </label>
        <LessonAssistant lesson={l} set={set} />
        {l.materials.map((m, i) => (
          <div key={i} className={stack + " rounded-xl border p-3"}>
            <label>
              Material {i + 1}
              <input
                required
                maxLength={160}
                className={field}
                value={m.title}
                onChange={(e) =>
                  set({
                    ...l,
                    materials: l.materials.map((x, j) =>
                      i === j ? { ...m, title: e.target.value } : x,
                    ),
                  })
                }
              />
            </label>
            <label>
              Link do material
              <input
                required
                type="url"
                pattern="https://.+"
                maxLength={2048}
                className={field}
                value={m.url}
                onChange={(e) =>
                  set({
                    ...l,
                    materials: l.materials.map((x, j) =>
                      i === j ? { ...m, url: e.target.value } : x,
                    ),
                  })
                }
              />
            </label>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                set({ ...l, materials: l.materials.filter((_, j) => i !== j) })
              }
            >
              Remover material
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          disabled={l.materials.length >= 20}
          onClick={() =>
            set({ ...l, materials: [...l.materials, { title: "", url: "" }] })
          }
        >
          <Plus size={16} />
          Adicionar material
        </Button>
      </form>
    </CrmDialog>
  );
}
