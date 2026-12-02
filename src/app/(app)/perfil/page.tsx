import { profilePhoto } from "@/server/profile-photo";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { ProfileForm } from "@/components/profile-form";

export default async function ProfilePage() {
  const session = await leerSesion(await headers());
  if (!session) redirect("/login");
  return <ProfileForm photo={profilePhoto(session.user.email, session.user.image)} custom={Boolean(session.user.image)} name={session.user.name} email={session.user.email} />;
}
