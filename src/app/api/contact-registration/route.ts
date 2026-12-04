import { apiError, parseBody } from "@/lib/api";
import {
  registrationBody,
  processRegistration,
} from "@/server/contact-registration";
import { ContactProfileError } from "@/server/contact-profile";
export async function POST(req: Request) {
  const body = await parseBody(req, registrationBody);
  if (!body.ok) return body.response;
  try {
    return Response.json(await processRegistration(body.data), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    return e instanceof ContactProfileError
      ? apiError(e.status, "registration", e.message)
      : apiError(500, "registration", "Não foi possível atualizar o cadastro.");
  }
}
