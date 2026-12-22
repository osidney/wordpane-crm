import { APP_VERSION, BUILD_COMMIT } from "@/lib/version";

// Mesmo identificador público do CRM, sem sondar o banco a cada retomada.
export const dynamic = "force-dynamic";
export function GET() {
  return Response.json(
    { version: APP_VERSION, commit: BUILD_COMMIT },
    { headers: { "Cache-Control": "no-store" } },
  );
}
