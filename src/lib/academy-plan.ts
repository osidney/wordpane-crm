import type { StudentData } from "./academy";

export const defaults = {
  startDays: 3,
  idleDays: 7,
  channel: "email" as "email" | "whatsapp",
  repeatDays: 7,
  limit: 1,
  weeklyGoal: 3,
};

export type Goal = {
  memberId: string;
  completed: number;
  target: number;
};

export type PersonalGoal = {
  personal: number | null;
  school: number;
  completed: number;
  muted: boolean;
  whatsapp: boolean;
};

export function nextSteps(data: StudentData) {
  const available = data.courses.filter((c) => c.accessible && c.lessons.length);
  const progress = new Map<string, StudentData["progress"]>();
  for (const row of data.progress) {
    const rows = progress.get(row.courseId) ?? [];
    rows.push(row);
    progress.set(row.courseId, rows);
  }
  const finished = new Set<string>();
  const paths = new Set<string>();
  const pending = available.flatMap((course) => {
    const rows = progress.get(course.id) ?? [];
    const done = new Set(rows.filter((p) => p.done).map((p) => p.lessonId));
    const next = course.lessons.find((l) => !done.has(l.id));
    const exam = data.exams?.[course.id];
    if (!next && (!exam || exam.scores.some((s) => s >= exam.minimum))) {
      finished.add(course.id);
      if (course.path) paths.add(course.path);
      return [];
    }
    const recent = rows.find((p) => !p.done && p.seconds > 0);
    const lesson = course.lessons.find((l) => l.id === recent?.lessonId && !done.has(l.id)) ?? next;
    return [{
      course, lesson,
      exhausted: !next && !!exam && exam.scores.length >= exam.limit,
      latest: Math.max(0, ...rows.map((r) => Date.parse(r.updatedAt))),
    }];
  });
  return pending.map((entry) => {
    const { course, lesson, exhausted, latest } = entry;
    const follows = (course.prerequisite && finished.has(course.prerequisite)) ||
      (course.path && paths.has(course.path));
    if (exhausted) return { ...entry, rank: 0, reason: "Tentativas esgotadas. Revise o curso e fale com a equipe." };
    if (!lesson) return { ...entry, rank: 4, reason: "Aulas concluídas. Falta a prova final." };
    if (latest) return { ...entry, rank: 3, reason: "Continue de onde parou" };
    if (follows) return { ...entry, rank: 2, reason: "Próximo passo da sua trilha" };
    return { ...entry, rank: 1, reason: "Comece seu treinamento" };
  }).sort((a, b) => b.rank - a.rank || b.latest - a.latest ||
    (a.lesson?.minutes ?? 0) - (b.lesson?.minutes ?? 0));
}
