import { z } from "zod";
import { videoSource } from "@/lib/academy";
const title = z.string().trim().min(1).max(160);
const description = z.string().max(10000);
const link = z
  .url({ protocol: /^https$/ })
  .max(2048)
  .refine((s) => {
    try {
      const u = new URL(s);
      return !u.username && !u.password;
    } catch {
      return false;
    }
  });
const uuid = z.uuid().toLowerCase();
const id = z.union([uuid, z.literal("")]);
const lesson = z.object({
  transcript: z.string().max(60000).optional(),
  id: uuid,
  module: title,
  title,
  description,
  url: link.refine(
    (s) => !!videoSource(s),
    "Use YouTube, Vimeo, Bunny, Cloudflare Stream ou MP4.",
  ),
  minutes: z.number().int().min(0).max(1440),
  materials: z.array(z.object({ title, url: link })).max(20),
});
const time = z.iso.datetime({ offset: true });
const course = z
  .object({
    id,
    title,
    description,
    category: z.string().max(160),
    cover: link.or(z.literal("")),
    instructor: z.string().max(160),
    published: z.boolean(),
    certificate: z.boolean(),
    path: z.string().trim().max(100).optional(),
    prerequisite: id.optional(),
    design: z
      .object({
        style: z.enum(["classic", "modern"]),
        color: z.string().regex(/^#[0-9a-f]{6}$/i),
        heading: z.string().trim().max(60),
        issuer: z.string().trim().max(80),
      })
      .optional(),
    signature: z.string().trim().max(100).optional(),
    statement: z.string().trim().max(300).optional(),
    exam: z
      .object({
        revision: uuid.optional(),
        minimum: z.number().int().min(1).max(100),
        limit: z.number().int().min(1).max(10),
        questions: z
          .array(
            z
              .object({
                text: z.string().trim().min(1).max(500),
                options: z
                  .array(z.string().trim().min(1).max(250))
                  .min(2)
                  .max(6),
                correct: z.number().int().min(0),
              })
              .refine(
                (q) =>
                  q.correct < q.options.length &&
                  new Set(q.options.map((o) => o.toLowerCase())).size ===
                    q.options.length,
                "Escolha uma alternativa correta e não repita opções.",
              ),
          )
          .min(1)
          .max(30),
      })
      .optional(),
    lessons: z.array(lesson).max(200),
    updatedAt: time.or(z.literal("")),
  })
  .refine(
    (c) => !c.published || c.lessons.length > 0,
    "Adicione uma aula antes de publicar.",
  )
  .refine(
    (c) => new Set(c.lessons.map((l) => l.id)).size === c.lessons.length,
    "Aula repetida.",
  );
const grant = z
  .object({
    id,
    courseId: uuid,
    memberId: uuid.nullable(),
    serviceId: title.nullable(),
    startsAt: time.nullable(),
    endsAt: time.nullable(),
  })
  .refine((g) => !!g.memberId !== !!g.serviceId, "Escolha um aluno ou serviço.")
  .refine(
    (g) =>
      !g.endsAt ||
      Date.parse(g.endsAt) > (g.startsAt ? Date.parse(g.startsAt) : Date.now()),
    "Revise o período de acesso.",
  );
export const adminSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), course }),
  z.object({
    action: z.literal("grant"),
    grant,
    welcome: z.object({ email: z.boolean(), whatsapp: z.boolean() }).optional(),
  }),
  z.object({ action: z.literal("revoke"), id: uuid }),
]);
export const studentSchema = z
  .object({
    action: z.literal("progress"),
    courseId: uuid,
    lessonId: uuid,
    done: z.boolean().optional(),
    note: description.optional(),
    seconds: z.number().int().min(0).max(86400).optional(),
  })
  .refine(
    (p) =>
      p.done !== undefined || p.note !== undefined || p.seconds !== undefined,
  );
