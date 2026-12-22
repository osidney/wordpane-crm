import s from "./registration-form.module.css";
import { WhatsApp } from "@/components/channel-icons";
import { CircleCheck } from "lucide-react";

export function RegistrationSuccess({ whatsappUrl }: { whatsappUrl: string | null }) {
  const canReturn = whatsappUrl && /^https:\/\/wa\.me\/[1-9]\d{6,14}$/.test(whatsappUrl);
  return (
    <section role="status" className={s.success}>
      <CircleCheck aria-hidden="true" className="text-brand-text" />
      <h2 className="text-lg font-semibold">Dados recebidos pela equipe</h2>
      <p>Seu cadastro foi atualizado. Você já pode voltar à conversa e continuar o atendimento.</p>
      {canReturn && <a className="inline-flex items-center gap-2 rounded-full border px-4 py-2 font-medium" href={whatsappUrl}><WhatsApp size={16} />Voltar à conversa no WhatsApp</a>}
    </section>
  );
}
