import { getAuth } from "@/lib/auth";

import { getSql } from "@/lib/db";
import { needsInstallation } from "@/server/auth/registration";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return getAuth().handler(req);
}

export async function POST(req: Request) {
  const path = new URL(req.url).pathname.replace(/\/+$/, "");
  if (path === "/api/auth/sign-up/email" && await needsInstallation()) {
    // Serialize the complete first signup, including credential and membership creation.
    return getSql().begin(async (tx) => {
      const [lock] = await tx`select pg_try_advisory_xact_lock(874202) as acquired`;
      if (!lock?.acquired || !(await needsInstallation()))
        return Response.json({ message: "A instalação já está em andamento ou foi concluída." }, { status: 409 });
      return getAuth().handler(req);
    });
  }
  return getAuth().handler(req);
}
