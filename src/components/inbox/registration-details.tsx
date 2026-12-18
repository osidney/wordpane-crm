"use client";
import { useEffect, useState } from "react";
import panel from "@/components/customer-panel.module.css";
import { BadgeCheck, RefreshCw } from "lucide-react";
import { RegistrationLink } from "@/components/contacts/registration-link";

type Props = {
  id: string;
  phone?: string | null;
  onDraft?: (text: string) => void;
  refreshKey: number;
  onView: () => void;
};

export function RegistrationDetails({ id, phone, onDraft, refreshKey, onView }: Props) {
  const [data, setData] = useState<{ registrationCompletedAt: string | null } | null>(null);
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
      const result: { registrationCompletedAt: string | null } = await response.json();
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
      <button type="button" className={panel.offerAction} onClick={() => setRetry(v => v + 1)}>
        <RefreshCw aria-hidden />
        Tentar carregar cadastro
      </button>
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
      />
    );
  }

  return (
    <button type="button" className={panel.offerAction} aria-haspopup="dialog"
      aria-label="Ver dados enviados na ficha do contato" title="Ver dados enviados" onClick={onView}>
      <BadgeCheck aria-hidden />
      Ver dados
    </button>
  );
}
