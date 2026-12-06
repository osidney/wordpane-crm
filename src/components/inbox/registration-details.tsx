"use client";
import { useEffect, useState } from "react";
import panel from "@/components/customer-panel.module.css";
import { BadgeCheck, ChevronDown, Pencil, RefreshCw } from "lucide-react";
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
  onEditContact: () => void;
};

export function RegistrationDetails({ id, phone, onDraft, refreshKey, onEditContact }: Props) {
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

  const editContact = (
    <button type="button" className={panel.offerAction} aria-haspopup="dialog" onClick={onEditContact}>
      <Pencil aria-hidden />
      Editar contato
    </button>
  );
  if (failed) {
    return (
      <div className="space-y-2">
        <button type="button" className={panel.offerAction} onClick={() => setRetry(v => v + 1)}>
          <RefreshCw aria-hidden />
          Tentar carregar cadastro
        </button>
        {editContact}
      </div>
    );
  }
  if (!data) return null;
  if (!data.registrationCompletedAt) {
    return (
      <RegistrationLink
        actionClassName={`${panel.offerAction} ${panel.disclosure}`}
        id={id}
        phone={phone}
        onDraft={onDraft}
        expandable
      >
        {editContact}
      </RegistrationLink>
    );
  }

  const values = { ...data.profile, ...data.contact };
  const fields = Object.entries(registrationLabels).map(([key, label]) => [label, values[key as RegistrationField]]);
  for (const [key, label] of Object.entries(socialLabels)) {
    fields.push([label, data.profile.socials[key as keyof typeof socialLabels] || ""]);
  }
  return (
    <details className="text-sm">
      <summary className={`${panel.offerAction} ${panel.disclosure} cursor-pointer`}>
        <BadgeCheck aria-hidden />
        Ver dados enviados
        <ChevronDown aria-hidden />
      </summary>
      <dl className="mt-3 space-y-2">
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
      <div className="mt-3">{editContact}</div>
    </details>
  );
}
