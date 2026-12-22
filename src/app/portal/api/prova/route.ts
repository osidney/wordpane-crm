import { apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { mismoOrigen } from "@/server/oauth/puerta";
import { academyEnabled } from "@/server/academy/access";
import {
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { submitExam, studentData } from "@/server/academy/service";
export async function POST(req: Request) {
  const org = await portalOrganization();
  const m = org && (await portalSession(org));
  if (!m || !mismoOrigen(req) || !(await academyEnabled(m.org)))
    return apiError(403, "forbidden", "Acesso indisponível.");
  const parsed = await parseBody(
    req,
    z.object({
      courseId: z.uuid(),
      revision: z.uuid(),
      answers: z.array(z.number().int().min(0).max(5)).min(1).max(30),
    }),
  );
  if (!parsed.ok) return parsed.response;
  const { courseId, revision, answers } = parsed.data;
  if (!(await submitExam(m, courseId, revision, answers)))
    return apiError(
      409,
      "conflict",
      "Prova indisponível. Confira a conclusão das aulas e as tentativas restantes.",
    );
  return Response.json(await studentData(m), {
    headers: { "Cache-Control": "private, no-store" },
  });
}
