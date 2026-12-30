import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { accessSchema } from "@/lib/auth/crm-access";
import { profileAssignmentSchema } from "@/lib/auth/access-profiles";
import { publish } from "@/server/events/bus";
import { mismoOrigen } from "@/server/oauth/puerta";
import { changeProfile, ProfileError, saveProfile } from "@/server/team/access-profiles";
import { profileDirectory } from "@/server/team/profile-directory";

const fields = {
  name: z.string().trim().min(1).max(32),
  description: z.string().trim().max(140),
  policy: accessSchema,
};
const memberId = z.string().min(1).max(160);
const command = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("create"), ...fields }),
  z.strictObject({ op: z.literal("edit"), ...fields, id: z.uuid(), version: z.number().int().positive(),
    memberIds: z.array(memberId).max(10000), inviteIds: z.array(z.uuid()).max(10000) }),
  z.strictObject({ op: z.literal("assign"), memberId, revision: z.number().int().positive(), assignment: profileAssignmentSchema }),
]);
const denied = () => apiError(403,"permission","Apenas o proprietário pode gerenciar os perfis de acesso.");
const headers = { "Cache-Control": "private, no-store" };

export const GET = withAuth(async s => {
  if (s.role !== "owner") return denied();
  return Response.json(await profileDirectory(s), { headers });
});

export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !mismoOrigen(req)) return denied();
  const body = await parseBody(req, command);
  if (!body.ok) return body.response;
  const input = body.data;
  try {
    if (input.op === "create") return Response.json({ profile: await saveProfile(s, input) }, { headers, status: 201 });
    const result = input.op === "assign"
      ? await changeProfile(s, input.memberId, input.revision, input.assignment).then(() => ({ ok: true }))
      : { profile: await saveProfile(s, input) };
    publish(s.organizationId, { type: "assignment.changed", data: { email: false } });
    return Response.json(result, { headers });
  } catch (error) {
    if (error instanceof ProfileError) return apiError(error.status, error.code, error.message);
    throw error;
  }
});
