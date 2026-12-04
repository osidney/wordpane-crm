import { RegistrationForm } from "@/components/contacts/registration-form";
export const metadata = {
  title: "Completar cadastro",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Page() {
  return <RegistrationForm />;
}
