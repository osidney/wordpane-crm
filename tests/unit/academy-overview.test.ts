import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdminData, Certificate, Course } from "@/lib/academy";
import { Access } from "@/app/(app)/cursos/access";
import { Dashboard } from "@/app/(app)/cursos/dashboard";
import {
  certificateTrend, filterActivity, filterCourses, overview, studyAdvice,
} from "@/app/(app)/cursos/overview";

const now = new Date(2026, 11, 22, 14).getTime();
const daysAgo = (n: number) => new Date(now - n * 86400000).toISOString();
const course: Course = {
  id: "vendas", title: "Pós-venda", category: "Comércio", path: "Retenção",
  instructor: "João", description: "", cover: "", published: true,
  certificate: true, lessons: [], updatedAt: daysAgo(4),
};
const data: AdminData = {
  courses: [
    course,
    { ...course, id: "draft", title: "Revisão", published: false },
    { ...course, id: "new", title: "Chamadas" },
  ],
  members: [
    { id: "one", name: "Luísa", email: "one@example.org" },
    { id: "two", name: "Carlos", email: "two@example.org" },
    { id: "three", name: "Vitória", email: "three@example.org" },
  ],
  students: [
    { memberId: "one", courseId: "vendas", percent: 10, lastAt: daysAgo(7) },
    { memberId: "two", courseId: "vendas", percent: 100, lastAt: daysAgo(9) },
    { memberId: "three", courseId: "vendas", percent: 90, lastAt: daysAgo(6.99) },
    { memberId: "four", courseId: "vendas", percent: 70, lastAt: daysAgo(10) },
    { memberId: "one", courseId: "draft", percent: 50, lastAt: daysAgo(8) },
  ],
  services: [{ id: "plan", name: "Serviço" }],
  grants: [
    { id: "grant", memberId: "one", serviceId: null, courseId: "vendas", startsAt: null, endsAt: null },
    { id: "other", memberId: "two", serviceId: null, courseId: "draft", startsAt: null, endsAt: null },
  ],
  certificates: [],
};

describe("Gestão de cursos", () => {
  it("conta alunos distintos e conclusões sem perder o histórico", () => {
    const result = overview(data, now);
    expect(result).toMatchObject({ students: 4, published: 2, finished: 1, attention: 1 });
    expect(result.courses[0]).toMatchObject({ started: 4, finished: 1, attention: 1 });
  });

  it("filtra cursos por situação, instrutor, trilha, categoria e nome sem acentos", () => {
    const { courses } = overview(data, now);
    expect(filterCourses(courses, "draft", "REVISAO").map((v) => v.course.id)).toEqual(["draft"]);
    expect(filterCourses(courses, "inactive", "comercio").map((v) => v.course.id)).toEqual(["new"]);
    expect(filterCourses(courses, "attention", "retencao").map((v) => v.course.id)).toEqual(["vendas"]);
    expect(filterCourses(courses, "published", " joao ")).toHaveLength(2);
    expect(filterCourses(courses, "draft", "pos-venda")).toHaveLength(0);
  });

  it("aponta somente pessoas ativas, em cursos publicados incompletos, a partir do sétimo dia", () => {
    const { activity } = overview(data, now);
    expect(filterActivity(activity, "attention", "", "").map((a) => a.memberId)).toEqual(["one"]);
    expect(filterActivity(activity, "learning", "draft", "luisa")).toHaveLength(1);
    expect(filterActivity(activity, "finished", "vendas", "TWO@")).toHaveLength(1);
    expect(filterActivity(activity, "all", "", "")[0]?.memberId).toBe("three");
  });

  it("usa o prazo configurado e recomenda a meta apenas ao aluno correspondente", () => {
    const report = overview({
      ...data, idleDays: 14, goals: [{ memberId: "one", completed: 2, target: 3 }],
    }, now);
    expect(report.attention).toBe(0);
    expect(studyAdvice(report.activity[0]!)).toContain("Falta 1 aula");
    expect(report.activity[1]?.goal).toBeUndefined();
    expect(studyAdvice(report.activity[3]!)).toBe("");
  });

  it("mantém os últimos quatorze dias de emissões no fuso local", () => {
    const sample: Certificate = {
      courseId: "vendas", title: "Curso", student: "Luísa", minutes: 15,
      instructor: "João", id: "cert", issuedAt: daysAgo(0),
    };
    const bars = certificateTrend([0, 0, 13, 14].map((n) => ({ ...sample, issuedAt: daysAgo(n) })), now);
    expect(bars).toHaveLength(14);
    expect(bars[0]?.total).toBe(1);
    expect(bars[13]?.total).toBe(2);
    expect(bars.reduce((sum, b) => sum + b.total, 0)).toBe(3);
  });

  it("oferece criação no estado vazio e pagina catálogos grandes", () => {
    const render = (courses: Course[]) => renderToStaticMarkup(createElement(Dashboard, {
      data: { ...data, courses }, edit: vi.fn(), access: vi.fn(),
    }));
    expect(render([])).toContain("Crie seu primeiro curso");
    const html = render(Array.from({ length: 8 }, (_, i) => ({ ...course, id: String(i) })));
    expect(html).toContain("Páginas do catálogo");
    expect(html.match(/<article/g)).toHaveLength(6);
  });

  it("abre a regra do aluno e curso certos, sem conceder acesso ou enviar convite", () => {
    const mutate = vi.fn();
    const review = (reviewMember: string) => renderToStaticMarkup(createElement(Access, {
      data, current: course, mutate, reviewMember, canSend: false, busy: false,
    }));
    const existing = review("one");
    expect(existing).toContain("Editar acesso");
    expect(existing).toContain('value="one" selected');
    expect(existing).not.toContain("Convite de boas-vindas");
    const indirect = review("two");
    expect(indirect).toContain("Sem regra individual");
    expect(indirect).toContain('value="two" selected');
    expect(indirect).not.toContain("WhatsApp");
    expect(mutate).not.toHaveBeenCalled();
  });
});
