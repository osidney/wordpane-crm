import { defaults } from "@/lib/academy-plan";
import type { AdminData } from "@/lib/academy";

export type CourseFilter = "all" | "draft" | "published" | "inactive" | "attention";
export type StudentFilter = "all" | "attention" | "finished" | "learning";

export function overview(data: AdminData, now: number) {
  const goals = new Map(data.goals?.map((goal) => [goal.memberId, goal]));
  const idleDays = data.idleDays ?? defaults.idleDays;
  const members = new Map(data.members.map((m) => [m.id, m]));
  const courses = data.courses.map((course) => ({
    course,
    minutes: course.lessons.reduce((total, l) => total + l.minutes, 0),
    started: 0,
    finished: 0,
    attention: 0,
  }));
  const index = new Map(courses.map((entry) => [entry.course.id, entry]));
  const activity = data.students.flatMap((student) => {
    const entry = index.get(student.courseId);
    if (!entry) return [];
    const member = members.get(student.memberId);
    const days = Math.floor((now - Date.parse(student.lastAt)) / 86_400_000);
    // O histórico não comprova acesso atual. Só sugerir revisão para perfis ativos.
    const attention = !!member && entry.course.published && student.percent < 100 && days >= idleDays;
    entry.started++;
    if (student.percent === 100) entry.finished++;
    if (attention) entry.attention++;
    return [{ ...student, member, course: entry.course, days, attention, goal: member && goals.get(member.id) }];
  });
  return {
    courses,
    idleDays,
    activity,
    students: new Set(activity.map((a) => a.memberId)).size,
    finished: activity.filter((a) => a.percent === 100).length,
    attention: activity.filter((a) => a.attention).length,
    published: courses.filter((c) => c.course.published).length,
  };
}

export type Overview = ReturnType<typeof overview>;

function normalize(value: string) {
  return value.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function filterCourses(courses: Overview["courses"], filter: CourseFilter, search: string) {
  const query = normalize(search);
  return courses.filter(({ course: c, started, attention }) => {
    if (filter === "draft" && c.published) return false;
    if (filter === "published" && !c.published) return false;
    if (filter === "inactive" && (!c.published || started)) return false;
    if (filter === "attention" && !attention) return false;
    return !query || [c.title, c.category, c.instructor, c.path].some(
      (text) => text && normalize(text).includes(query),
    );
  });
}

export function filterActivity(activity: Overview["activity"], filter: StudentFilter, courseId: string, search: string) {
  const query = normalize(search);
  return activity.filter((a) => {
    if (courseId && a.course.id !== courseId) return false;
    if (filter === "finished" && a.percent !== 100) return false;
    if (filter === "learning" && a.percent === 100) return false;
    if (filter === "attention" && !a.attention) return false;
    return !query || [a.member?.name, a.member?.email].some(
      (text) => text && normalize(text).includes(query),
    );
  }).sort((a, b) => filter === "attention"
    ? a.lastAt.localeCompare(b.lastAt)
    : b.lastAt.localeCompare(a.lastAt));
}

export function certificateTrend(certificates: AdminData["certificates"], now: number) {
  const counts = new Map<string, number>();
  for (const certificate of certificates) {
    const day = new Date(certificate.issuedAt).toDateString();
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return Array.from({ length: 14 }, (_, i) => {
    const day = new Date(now);
    day.setDate(day.getDate() - 13 + i);
    return {
      label: day.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      total: counts.get(day.toDateString()) ?? 0,
    };
  });
}

export function studyAdvice(activity: Overview["activity"][number]) {
  if (!activity.member || !activity.course.published) return "";
  if (activity.percent === 100)
    return activity.course.path ? "Confira a próxima etapa da trilha." : "Sugira outro curso.";
  if (activity.attention) return "Confira o acesso antes de sugerir a retomada.";
  if (activity.goal) {
    const remaining = activity.goal.target - activity.goal.completed;
    if (remaining <= 0) return "Meta semanal atingida.";
    return remaining === 1 ? "Falta 1 aula para atingir a meta." : "Faltam " + remaining + " aulas para atingir a meta.";
  }
  return "";
}
