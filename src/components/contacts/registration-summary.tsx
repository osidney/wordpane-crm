import { type ContactProfile, socialLabels } from "@/lib/contact-profile";
import { registrationLabels, type RegistrationField } from "@/lib/contact-registration";

export type RegistrationData = {
  registrationCompletedAt: string | null;
  profile: ContactProfile;
  contact: { name: string; phone: string | null };
};

export function RegistrationSummary({ data }: { data: RegistrationData }) {
  if (!data.registrationCompletedAt) return <p role="status">Nenhum envio encontrado para este contato.</p>;
  const values = { ...data.profile, ...data.contact };
  const fields = Object.entries(registrationLabels).map(([key, label]) => [label, values[key as RegistrationField]]);
  for (const [key, label] of Object.entries(socialLabels)) {
    fields.push([label, data.profile.socials[key as keyof typeof socialLabels] || ""]);
  }
  return (
    <section className="min-w-0 text-sm">
      <h3 className="font-semibold">Dados do cadastro atual</h3>
      <p className="text-xs text-text-2">Dados enviados em {new Date(data.registrationCompletedAt).toLocaleString("pt-BR")}. A ficha pode incluir alterações posteriores.</p>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2 [&>div]:min-w-0">
        {fields.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-text-3">{label}</dt>
            <dd className="break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {data.profile.people.length > 0 && (
        <section className="mt-3 border-t pt-2">
          <h4 className="text-xs text-text-3">Contatos da empresa</h4>
          <ul>{data.profile.people.map((person, index) => (
            <li key={index} className="mt-1 break-words">{[person.name, person.role, person.email, person.phone].filter(Boolean).join(" · ")}</li>
          ))}</ul>
        </section>
      )}
    </section>
  );
}
