import {
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { portalPicture } from "@/server/customer-portal/avatar";
import { contactPhoto } from "@/server/contact-photo";

// Only the current member's WhatsApp profile, never a caller-supplied contact.
export async function GET() {
  const org = await portalOrganization();
  const m = org && (await portalSession(org));
  const headers = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    Vary: "Cookie",
  };
  if (
    m &&
    m.role === "manager" &&
    (await portalPicture(m)).linked === "whatsapp"
  ) {
    const url = await contactPhoto(m.org, m.contactId).catch(() => null);
    if (
      url &&
      /(^|\.)(whatsapp\.net|whatsapp\.com|fbcdn\.net)$/i.test(
        new URL(url).hostname,
      )
    )
      return new Response(null, {
        status: 302,
        headers: { ...headers, Location: url },
      });
  }
  return new Response(null, { status: 204, headers });
}
