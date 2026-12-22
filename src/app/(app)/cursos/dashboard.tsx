import {
  Users,
  BookOpen,
  Award,
  ChartNoAxesCombined,
  ChartColumn,
  History,
  Pencil,
  ArrowRight,
  Plus,
  GraduationCap,
} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { Button } from "@/components/ui/button";
import type { AdminData, Course } from "@/lib/academy";
import { Panel, row, split, muted, date } from "./shared";
export function Dashboard({
  data,
  edit,
  access,
}: {
  data: AdminData;
  edit: (c?: Course) => void;
  access: () => void;
}) {
  const { students, courses, certificates, members } = data;
  const people = new Map(members.map((m) => [m.id, m.name]));
  const published = courses.filter((c) => c.published).length;
  const byId = new Map(courses.map((c) => [c.id, c]));
  const stalled = students.filter(
    (s) =>
      s.percent < 100 &&
      byId.get(s.courseId)?.published &&
      Date.now() - Date.parse(s.lastAt) >= 7 * 86400000,
  );
  const done = students.filter((s) => s.percent === 100).length;
  const bars = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 13 + i);
    return {
      day: d.toLocaleDateString("pt-BR"),
      certs: certificates.filter(
        (c) => new Date(c.issuedAt).toDateString() === d.toDateString(),
      ).length,
    };
  });
  const peak = Math.max(...bars.map((b) => b.certs));
  return (
    <>
      <MetricGrid>
        <Metric
          label="Alunos com atividade"
          value={new Set(students.map((s) => s.memberId)).size}
          icon={Users}
        />
        <Metric
          label="Cursos publicados"
          value={published}
          icon={BookOpen}
          tone="violet"
        />
        <Metric
          label="Conclusão entre cursos iniciados"
          value={
            students.length
              ? Math.round((100 * done) / students.length) + "%"
              : "—"
          }
          icon={ChartNoAxesCombined}
          tone="blue"
        />
        <Metric
          label="Certificados emitidos"
          value={certificates.length}
          icon={Award}
          tone="amber"
        />
      </MetricGrid>
      <div className={split}>
        <Panel
          icon={ChartColumn}
          title="Certificados por dia"
          action={<span className={muted}>Últimos 14 dias</span>}
        >
          {peak ? (
            <div className="flex h-44 items-end gap-1 border-b">
              {bars.map((b) => (
                <div
                  key={b.day}
                  className="flex h-full min-w-0 flex-1 flex-col justify-end text-center text-xs"
                  title={b.day + " · " + b.certs}
                  aria-label={b.day + " · " + b.certs + " certificados"}
                >
                  {b.certs || ""}
                  <div
                    className="rounded-t bg-primary"
                    style={{ height: Math.max(1, (80 * b.certs) / peak) + "%" }}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed p-6 text-center text-text-2">
              Nenhum certificado emitido neste período.
            </p>
          )}
          <div className={row}>
            <span>{bars[0]?.day}</span>
            <span>Hoje</span>
          </div>
        </Panel>
        <Panel icon={GraduationCap} title="Conclusão por curso">
          <div className="max-h-44 space-y-4 overflow-y-auto">
            {courses.map((c) => {
              const entries = students.filter((s) => s.courseId === c.id);
              const n = entries.filter((s) => s.percent === 100).length;
              return (
                <div key={c.id}>
                  <div className={row}>
                    <strong>{c.title}</strong>
                    <span>
                      {n} de {entries.length}
                    </span>
                  </div>
                  <progress
                    aria-label={c.title}
                    value={n}
                    max={entries.length || 1}
                    className="mt-1 block h-2 w-full accent-primary"
                  />
                </div>
              );
            })}
            {!courses.length && "Crie seu primeiro curso."}
          </div>
          <Button variant="outline" onClick={access}>
            Gerenciar acessos
            <ArrowRight size={15} />
          </Button>
        </Panel>
      </div>
      <Panel icon={BookOpen} title="Meus cursos">
        {courses.length ? (
          <div className="grid gap-3 lg:grid-cols-2">
            {courses.map((c) => (
              <div key={c.id} className={row + " rounded-xl border p-3"}>
                <div className="min-w-0">
                  <strong>{c.title}</strong>
                  <p className={muted}>
                    {c.published ? "Publicado" : "Rascunho"} ·{" "}
                    {c.lessons.length} aulas ·{" "}
                    {c.lessons.reduce((a, l) => a + l.minutes, 0)} min
                  </p>
                </div>
                <Button size="sm" variant="outline" onClick={() => edit(c)}>
                  <Pencil size={15} />
                  Editar
                </Button>
              </div>
            ))}
          </div>
        ) : (
          <Button className="justify-self-start" onClick={() => edit()}>
            <Plus size={16} />
            Criar primeiro curso
          </Button>
        )}
      </Panel>
      {stalled.length > 0 && (
        <details className="rounded-xl border border-brand-soft bg-brand-tint p-4">
          <summary className="cursor-pointer font-semibold text-brand-text">
            Acompanhamento sugerido · {stalled.length} matrículas sem avanço há
            pelo menos 7 dias
          </summary>
          <p className="my-2">
            Confira os acessos antes de oferecer ajuda para retomar as aulas.
          </p>
          <ul className="mb-3 max-h-48 divide-y overflow-y-auto">
            {stalled.map((s) => (
              <li className="py-2" key={s.memberId + s.courseId}>
                {people.get(s.memberId) || "Aluno"} ·{" "}
                {byId.get(s.courseId)?.title} · {s.percent}% · {date(s.lastAt)}
              </li>
            ))}
          </ul>
          <Button variant="outline" onClick={access}>
            Revisar acessos
          </Button>
        </details>
      )}
      <Panel icon={History} title="Atividade recente">
        {!students.length && (
          <p className={muted}>
            O progresso aparecerá quando os alunos iniciarem as aulas.
          </p>
        )}
        <div className="max-h-96 divide-y overflow-y-auto">
          {[...students]
            .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
            .map((s) => (
              <div
                key={s.memberId + s.courseId}
                className="grid items-center gap-2 py-3 md:grid-cols-4"
              >
                <strong>{people.get(s.memberId) || "Aluno"}</strong>
                <span>{byId.get(s.courseId)?.title}</span>
                <span>{date(s.lastAt)}</span>
                <span className="justify-self-start rounded-full bg-brand-tint px-3 py-1 text-xs font-semibold text-brand-text">
                  {s.percent === 100 ? "Concluído" : s.percent + "% concluído"}
                </span>
              </div>
            ))}
        </div>
      </Panel>
    </>
  );
}
