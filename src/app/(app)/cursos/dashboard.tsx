import Image from "next/image";
import { useMemo, useRef, useState, type RefObject } from "react";
import {
  ArrowRight, Award, BookOpen, ChartColumn, ChartNoAxesCombined,
  ChevronLeft, ChevronRight, CirclePlay, Clock3, GraduationCap,
  KeyRound, LibraryBig, Pencil, Plus, Route, Search, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { formFieldClass } from "@/components/ui/form-field";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { PageControls } from "@/components/ui/page-controls";
import type { AdminData, Course } from "@/lib/academy";
import { date, row } from "./shared";
import {
  certificateTrend, filterActivity, filterCourses, overview, studyAdvice,
  type CourseFilter, type Overview, type StudentFilter,
} from "./overview";
import styles from "./dashboard.module.css";

type Actions = {
  edit: (c?: Course) => void;
  access: (c: Course, memberId?: string) => void;
};

const pageSize = 6;

function focusSection(section: RefObject<HTMLElement | null>) {
  section.current?.focus({ preventScroll: true });
  section.current?.scrollIntoView({ block: "start" });
}

function Pages({ count, page, change, label }: {
  count: number;
  page: number;
  change: (page: number) => void;
  label: string;
}) {
  const pages = Math.ceil(count / pageSize);
  if (pages < 2) return null;
  return (
    <PageControls
      label={label}
      page={page}
      pages={pages}
      previous={
        <button type="button" disabled={page === 1} onClick={() => change(page - 1)}>
          <ChevronLeft aria-hidden /><span>Anterior</span>
        </button>
      }
      next={
        <button type="button" disabled={page === pages} onClick={() => change(page + 1)}>
          <span>Próxima</span><ChevronRight aria-hidden />
        </button>
      }
    />
  );
}

function CourseCard({ entry, edit, access, students }: Actions & {
  entry: Overview["courses"][number];
  students: (course: Course, attention: boolean) => void;
}) {
  const { course: c, minutes, started, finished, attention } = entry;
  const [failed, setFailed] = useState(false);
  const lessons = c.lessons.length;
  const percentage = started ? Math.round(100 * finished / started) : 0;
  const cover = c.cover && !failed;
  return (
    <article className={styles.course}>
      <div className={styles.cover} data-draft={!c.published}>
        {cover ? (
          <Image unoptimized fill src={c.cover} alt="" referrerPolicy="no-referrer" loading="lazy"
            onError={() => setFailed(true)} />
        ) : (
          <GraduationCap size={72} strokeWidth={1.4} aria-hidden />
        )}
        <span className={styles.badge}>
          {c.published ? "Publicado" : "Rascunho"}
        </span>
      </div>
      <div className={styles.body}>
        {c.category && <p className={styles.category}>{c.category}</p>}
        <h3 className="text-base font-bold leading-snug">{c.title}</h3>
        {c.path && <p className="flex items-center gap-1.5 text-xs text-text-2">
          <Route size={14} className="shrink-0" aria-hidden /> {c.path}
        </p>}
        <div className={styles.metadata}>
          <span><CirclePlay size={14} />{lessons} {lessons === 1 ? "aula" : "aulas"}</span>
          <span><Clock3 size={14} />{minutes} min</span>
          {c.certificate && <span><Award size={14} />Certificado</span>}
        </div>
        <div className="mt-auto pt-2">
          {started ? (
            <>
              <div className={row + " text-xs text-text-2"}>
                <span>Conclusão · {finished} de {started}</span>
                <strong className="text-brand-text">{percentage}%</strong>
              </div>
              <progress className={styles.progress} value={finished} max={started}
                aria-label={"Conclusão de " + c.title} />
            </>
          ) : (
            <p className="text-sm text-text-2">
              {!c.published
                ? lessons ? "Revise o conteúdo antes de publicar." : "Adicione a primeira aula."
                : "Nenhum aluno iniciou as aulas."}
            </p>
          )}
        </div>
      </div>
      <footer className={styles.actions}>
        <Button variant="outline" size="sm" onClick={() => edit(c)}
          aria-label={"Editar " + c.title}>
          <Pencil size={14} />{c.published ? "Editar" : "Continuar edição"}
        </Button>
        {started ? (
          <Button variant="ghost" size="sm" className="text-brand-text"
            onClick={() => students(c, !!attention)}>
            {attention ? "Revisar alunos (" + attention + ")" : "Ver alunos"} <ArrowRight size={14} />
          </Button>
        ) : c.published ? (
          <Button variant="ghost" size="sm" className="text-brand-text" onClick={() => access(c)}>
            <KeyRound size={14} />Gerenciar acessos
          </Button>
        ) : null}
      </footer>
    </article>
  );
}

function Catalog({ summary, edit, access, students }: Actions & {
  summary: Overview;
  students: (course: Course, attention: boolean) => void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<CourseFilter>("all");
  const [page, setPage] = useState(1);
  const section = useRef<HTMLElement>(null);
  const results = filterCourses(summary.courses, filter, search);
  const drafts = summary.courses.length - summary.published;
  return (
    <section ref={section} tabIndex={-1} aria-labelledby="course-catalog" className={styles.catalog}>
      <div className={row}>
        <h2 id="course-catalog" className={styles.heading}>
          <LibraryBig size={19} /> Catálogo de cursos
          <span className="wp-count" aria-live="polite">{results.length}</span>
        </h2>
        <div className={styles.filters}>
          <label className="relative min-w-0">
            <Search className="absolute left-3 top-3 text-text-2" size={16} aria-hidden />
            <input type="search" className={formFieldClass + " pl-9"} value={search}
              aria-label="Buscar por curso, categoria, trilha ou instrutor"
              placeholder="Curso, categoria, trilha ou instrutor"
              onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </label>
          <select aria-label="Filtrar catálogo" className={formFieldClass} value={filter}
            onChange={(e) => { setFilter(e.target.value as CourseFilter); setPage(1); }}>
            <option value="all">Todos os cursos</option>
            <option value="published">Publicados ({summary.published})</option>
            <option value="draft">Rascunhos ({drafts})</option>
            <option value="inactive">Publicados sem atividade</option>
            <option value="attention">Alunos sem avanço</option>
          </select>
        </div>
      </div>
      {results.length ? (
        <div className={styles.cards}>
          {results.slice((page - 1) * pageSize, page * pageSize).map((entry) => (
            <CourseCard key={entry.course.id} entry={entry} edit={edit} access={access} students={students} />
          ))}
        </div>
      ) : (
        <EmptyState icon={Search} title="Nenhum curso encontrado"
          description="Tente outro termo ou selecione todos os cursos."
          action={<Button variant="outline" onClick={() => { setSearch(""); setFilter("all"); setPage(1); }}>Limpar filtros</Button>} />
      )}
      <Pages page={page} count={results.length} label="Páginas do catálogo"
        change={(next) => { setPage(next); focusSection(section); }} />
    </section>
  );
}

function Certificates({ bars }: { bars: ReturnType<typeof certificateTrend> }) {
  const total = bars.reduce((sum, bar) => sum + bar.total, 0);
  const peak = Math.max(...bars.map((bar) => bar.total));
  return (
    <section className={styles.panel}>
      <h2 className={styles.heading}><ChartColumn size={19} /> Certificados emitidos</h2>
      <div className="flex items-baseline gap-2">
        <strong className="text-2xl">{total}</strong>
        <span className="text-xs text-text-2">nos últimos 14 dias</span>
      </div>
      {peak ? (
        <>
          <div className="flex h-36 items-end gap-1 border-b">
            {bars.map(({ label, total }) => (
              <div key={label} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center text-xs"
                title={label + " · " + total}>
                <span className="sr-only">{label} · {total} certificados</span>
                <span aria-hidden className="truncate">{total || ""}</span>
                <div className="rounded-t bg-primary"
                  style={{ height: (80 * total) / peak + "%" }} />
              </div>
            ))}
          </div>
          <div className={row + " text-xs text-text-2"}>
            <span>{bars[0]?.label}</span><span>{bars[6]?.label}</span><span>Hoje</span>
          </div>
        </>
      ) : (
        <p className="text-sm text-text-2">O gráfico aparecerá quando houver emissões no período.</p>
      )}
    </section>
  );
}

export function Dashboard({ data, edit, access }: Actions & { data: AdminData }) {
  const [now] = useState(() => Date.now());
  const summary = useMemo(() => overview(data, now), [data, now]);
  const bars = useMemo(() => certificateTrend(data.certificates, now), [data, now]);
  const section = useRef<HTMLElement>(null);
  const [course, setCourse] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StudentFilter>("all");
  const [page, setPage] = useState(1);
  const results = useMemo(
    () => filterActivity(summary.activity, filter, course, search),
    [summary.activity, filter, course, search],
  );
  const count = summary.activity.length;
  const delay = summary.idleDays + (summary.idleDays === 1 ? " dia" : " dias");
  function showStudents(courseId: string, status: StudentFilter) {
    setPage(1);
    setCourse(courseId);
    setSearch("");
    setFilter(status);
    focusSection(section);
  }
  if (!data.courses.length) return (
    <EmptyState className="rounded-2xl border bg-card" icon={GraduationCap}
      title="Crie seu primeiro curso"
      description="Organize as aulas, configure o certificado e publique o curso antes de convidar os alunos."
      action={<Button onClick={() => edit()}><Plus size={16} />Criar curso</Button>} />
  );
  return (
    <>
      <div className={styles.metrics}>
        <MetricGrid>
          <Metric label="Cursos publicados" value={summary.published} icon={BookOpen}>
            {data.courses.length - summary.published} em rascunho
          </Metric>
          <Metric label="Alunos com atividade" value={summary.students} icon={Users} tone="blue">
            {count} {count === 1 ? "matrícula iniciada" : "matrículas iniciadas"}
          </Metric>
          <Metric label="Taxa de conclusão" value={count ? Math.round((100 * summary.finished) / count) + "%" : "—"}
            icon={ChartNoAxesCombined} tone="teal">
            {count ? summary.finished + " de " + count + " " + (count === 1 ? "matrícula" : "matrículas") : "Sem atividade registrada"}
          </Metric>
          <Metric label="Certificados emitidos" value={data.certificates.length} icon={Award} tone="amber">
            {bars.reduce((total, bar) => total + bar.total, 0)} nos últimos 14 dias
          </Metric>
        </MetricGrid>
      </div>

      <Catalog summary={summary} edit={edit} access={access}
        students={(c, attention) => showStudents(c.id, attention ? "attention" : "all")} />

      <div className={styles.bottom}>
        <section ref={section} tabIndex={-1} aria-labelledby="course-activity" className={styles.panel}>
          <div className={row}>
            <h2 id="course-activity" className={styles.heading}>
              <Users size={19} /> Acompanhamento dos alunos
              <span className="wp-count" aria-live="polite">{results.length}</span>
            </h2>
            {summary.attention > 0 && (
              <Button variant="outline" size="sm" onClick={() => showStudents("", "attention")}>
                <Clock3 size={14} />Sem avanço há {delay} ou mais ({summary.attention})
              </Button>
            )}
          </div>
          {count ? (
            <>
              <div className={styles.studentFilters}>
                <input type="search" aria-label="Buscar aluno" placeholder="Nome ou e-mail"
                  className={formFieldClass} value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
                <select aria-label="Curso do aluno" value={course} className={formFieldClass}
                  onChange={(e) => { setCourse(e.target.value); setPage(1); }}>
                  <option value="">Todos os cursos</option>
                  {data.courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
                </select>
                <select aria-label="Filtrar progresso" value={filter} className={formFieldClass}
                  onChange={(e) => { setFilter(e.target.value as StudentFilter); setPage(1); }}>
                  <option value="all">Toda atividade</option>
                  <option value="attention">Sem avanço há {delay} ou mais</option>
                  <option value="learning">Em andamento</option>
                  <option value="finished">Concluídos</option>
                </select>
              </div>
              {results.length ? (
                <ul className="divide-y">
                  {results.slice((page - 1) * pageSize, page * pageSize).map((a) => (
                    <li key={a.memberId + a.courseId} className={styles.student}>
                      <div>
                        <strong>{a.member?.name || "Aluno indisponível"}</strong>
                        <p className="text-xs text-text-2">{a.course.title}</p>
                        {a.goal && <p className="mt-1 text-xs text-brand-text">
                          Meta semanal · {a.goal.completed}/{a.goal.target} aulas
                        </p>}
                      </div>
                      <div>
                        <p className="text-xs font-semibold">
                          {a.percent === 100 ? "Concluído" : a.percent + "% concluído"}
                        </p>
                        <progress className={styles.progress} value={a.percent} max={100}
                          aria-label={"Progresso de " + (a.member?.name || "aluno")} />
                      </div>
                      <span className="text-xs text-text-2" title={date(a.lastAt)}>
                        {a.attention ? "Sem avanço há " + a.days + (a.days === 1 ? " dia" : " dias") : date(a.lastAt)}
                        {studyAdvice(a) && <span className="mt-1 block font-medium text-foreground">{studyAdvice(a)}</span>}
                      </span>
                      {a.member && (
                        <Button variant="outline" size="sm" onClick={() => access(a.course, a.memberId)}>
                          Revisar acesso <ArrowRight size={14} />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="Nenhum aluno com esses filtros" icon={Search}
                  action={<Button variant="outline" onClick={() => showStudents("", "all")}>Limpar filtros</Button>} />
              )}
              <Pages page={page} count={results.length} label="Páginas de acompanhamento"
                change={(next) => { setPage(next); focusSection(section); }} />
            </>
          ) : (
            <p className="text-sm text-text-2">O progresso aparecerá quando os alunos iniciarem as aulas.</p>
          )}
        </section>
        <Certificates bars={bars} />
      </div>
    </>
  );
}
