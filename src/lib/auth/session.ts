import { readCrmAccess } from "@/server/access/scope";
import type { CrmAccess } from "./crm-access";
import { headers } from "next/headers";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { resolveMembership } from "@/server/auth/on-signup";

export type SessionContext = {
  userId: string;
  organizationId: string;
  role: string;
  access?: CrmAccess;
};

export class UnauthorizedError extends Error {
  constructor(message = "Acesso não autenticado") {
    super(message);
    this.name = "UnauthorizedError";
  }
}

/**
 * Sesión + organización activa para route handlers y server components.
 * Lanza UnauthorizedError si no hay sesión u organización.
 */
export async function requireSession(): Promise<SessionContext> {
  const session = await leerSesion(await headers());
  if (!session) throw new UnauthorizedError();
  // La sesión puede crearse antes de que la membresía exista (registro
  // inicial) — la membresía en BD es la fuente de verdad de org + rol.
  const membership = await resolveMembership(session.user.id);
  if (!membership) {
    throw new UnauthorizedError("A sessão não tem uma empresa ativa");
  }
  return {
    userId: session.user.id,
    organizationId: membership.organizationId,
    role: membership.role,
    ...(membership.role !== "owner" ? { access: await readCrmAccess(membership.organizationId, session.user.id) } : {}),
  };
}

/** Igual que requireSession pero devuelve null en vez de lanzar. */
export async function getSessionOrNull(): Promise<SessionContext | null> {
  try {
    return await requireSession();
  } catch {
    return null;
  }
}
