"use client";
import { useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import { RegistrationLink } from "@/components/contacts/registration-link";
import { type ContactProfile, socialLabels } from "@/lib/contact-profile";
import { registrationLabels, type RegistrationField } from "@/lib/contact-registration";

type Detail = {
  registrationCompletedAt: string | null;
  profile: ContactProfile;
  contact: { name: string; phone: string | null };
};

type Props = {
  id: string;
  phone?: string | null;
  onDraft?: (text: string) => void;
  refreshKey: number;
};

export function RegistrationDetails({ id, phone, onDraft, refreshKey }: Props) {
  const [data, setData] = useState<Detail | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const response = await fetch("/api/contacts/" + encodeURIComponent(id) + "/profile", {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw Error();
      const result: Detail = await response.json();
      if (!controller.signal.aborted) {
        setData(result);
        setFailed(false);
      }
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [id, refreshKey, retry]);

  if (failed) {
    return (
      <p role="alert" className="text-sm">
        Não foi possível carregar o cadastro.{" "}
        <button type="button" className="underline" onClick={() => setRetry((v) => v + 1)}>
          Tentar novamente
        </button>
      </p>
    );
  }
  if (!data) return <p role="status" className="text-sm text-text-3">Carregando cadastro…</p>;
  if (!data.registrationCompletedAt) {
    return <RegistrationLink id={id} phone={phone} onDraft={onDraft} />;
  }

  const values = { ...data.profile, ...data.contact };
  const fields = Object.entries(registrationLabels).map(([key, label]) => [label, values[key as RegistrationField]]);
  for (const [key, label] of Object.entries(socialLabels)) {
    fields.push([label, data.profile.socials[key as keyof typeof socialLabels] || ""]);
  }
  const filled = fields.filter(([, value]) => value);
  return (
    <div className="space-y-2 text-sm">
      <p className="flex items-center gap-1 font-medium">
        <BadgeCheck aria-hidden="true" size={16} className="text-brand-text" />
        Cadastro preenchido pelo cliente
      </p>
      {filled.length === 0 ? (
        <p className="text-text-3">O cliente concluiu o cadastro.</p>
      ) : (
        <dl className="space-y-2">
          {filled.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-text-3">{label}</dt>
              <dd className="break-words">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {data.profile.people.length > 0 && (
        <section className="border-t pt-2">
          <h4 className="text-xs text-text-3">Contatos da empresa</h4>
          <ul>
            {data.profile.people.map((person, index) => (
              <li key={index} className="mt-1 break-words">
                {[person.name, person.role, person.email, person.phone].filter(Boolean).join(" · ")}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
