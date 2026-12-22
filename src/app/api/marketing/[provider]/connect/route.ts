import type { NextRequest } from "next/server";
import { oauth } from "@/server/marketing/connectors/oauth";
export const dynamic = "force-dynamic";
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  return oauth(req, (await params).provider, false);
}
