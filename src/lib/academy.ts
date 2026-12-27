export type Lesson = {
  transcript?: string;
  id: string;
  module: string;
  title: string;
  description: string;
  url: string;
  minutes: number;
  materials: { title: string; url: string }[];
};
export type Exam = {
  questions: { text: string; options: string[]; correct: number }[];
  minimum: number;
  limit: number;
  revision?: string;
};
export type CertificateDesign = {
  style: "classic" | "modern";
  color: string;
  heading: string;
  issuer: string;
};
export type Course = {
  exam?: Exam;
  path?: string;
  prerequisite?: string;
  design?: CertificateDesign;
  signature?: string;
  statement?: string;
  id: string;
  title: string;
  description: string;
  category: string;
  cover: string;
  instructor: string;
  published: boolean;
  certificate: boolean;
  lessons: Lesson[];
  updatedAt: string;
};
export type Grant = {
  id: string;
  courseId: string;
  memberId: string | null;
  serviceId: string | null;
  startsAt: string | null;
  endsAt: string | null;
};
export type Progress = {
  courseId: string;
  lessonId: string;
  done: boolean;
  note: string;
  seconds: number;
  updatedAt: string;
};
export type Certificate = {
  design?: CertificateDesign;
  signature?: string;
  statement?: string;
  id: string;
  courseId: string;
  title: string;
  student: string;
  instructor: string;
  minutes: number;
  issuedAt: string;
};
export type StudentData = {
  support?: boolean;
  exams?: Record<
    string,
    {
      questions: Omit<Exam["questions"][number], "correct">[];
      minimum: number;
      limit: number;
      revision: string;
      scores: number[];
    }
  >;
  courses: (Course & {
    accessible: boolean;
    lessonCount: number;
    minutes: number;
  })[];
  progress: Progress[];
  certificates: Certificate[];
  name: string;
};
export type AdminData = {
  goals?: import("./academy-plan").Goal[];
  idleDays?: number;
  courses: Course[];
  grants: Grant[];
  members: { id: string; name: string; email: string }[];
  services: { id: string; name: string }[];
  students: {
    memberId: string;
    courseId: string;
    percent: number;
    lastAt: string;
  }[];
  certificates: Certificate[];
};
export type AdminAction =
  | { action: "save"; course: Course }
  | {
      action: "grant";
      grant: Grant;
      welcome?: { email: boolean; whatsapp: boolean };
    }
  | { action: "revoke"; id: string };
export type StudentAction = {
  action: "progress";
  courseId: string;
  lessonId: string;
  done?: boolean;
  note?: string;
  seconds?: number;
};
import { academyVideo } from "./academy-video";
export function videoSource(
  url: string,
): { kind: "embed" | "mp4"; url: string } | null {
  const video = academyVideo(url);
  return video
    ? { kind: video.kind === "video" ? "mp4" : "embed", url: video.src }
    : null;
}
