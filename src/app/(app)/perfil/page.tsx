import { profilePhoto } from "@/server/profile-photo";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { resolveMembership } from "@/server/auth/on-signup";
import { aparienciaActual } from "@/server/apariencia";
import { ProfileForm } from "@/components/profile-form";

export default async function ProfilePage() {
  const session = await leerSesion(await headers());
  if (!session) redirect("/login");
  const member = await resolveMembership(session.user.id);
  if (!member) redirect("/login");
  const { apariencia } = await aparienciaActual(member.organizationId);
  const since = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "America/Sao_Paulo" })
    .format(session.user.createdAt);
  return <ProfileForm
    photo={profilePhoto(session.user.email, session.user.image)}
    custom={Boolean(session.user.image)}
    name={session.user.name}
    email={session.user.email}
    role={member.role === "owner" ? "Proprietário" : member.role === "admin" ? "Administrador" : "Equipe"}
    since={since}
    appearance={apariencia}
  />;
}
