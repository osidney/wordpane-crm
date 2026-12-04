import { createHash } from "node:crypto";
import { registrationWhatsappUrl } from "@/server/registration-completion";
import { z } from "zod";
import { billingDetails } from "@/lib/billing-profile";
import { parseBody } from "@/lib/api";
import { asaasEnabled } from "@/server/asaas/access";
import { submitProfile } from "@/server/asaas/profile";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { BillingError } from "@/server/asaas/client";
export async function POST(req: Request) {
  if (!asaasEnabled()) return new Response(null, { status: 404 });
  if (
    !checkRateLimit("billing-registration:" + clientIp(req.headers), {
      windowMs: 60000,
      max: 30,
    }).allowed
  )
    return new Response(null, { status: 429 });
  const input = await parseBody(
    req,
    z.object({ token: z.string().min(32).max(1024), profile: billingDetails }),
  );
  if (!input.ok) return input.response;
  try {
    if (await submitProfile(input.data.token, input.data.profile))
      return Response.json({ saved: true, whatsappUrl: await registrationWhatsappUrl(createHash("sha256").update(input.data.token).digest("hex")) });
  } catch (err) {
    if (!(err instanceof BillingError))
      return new Response(null, { status: 500 });
  }
  return new Response(null, { status: 410 });
}
