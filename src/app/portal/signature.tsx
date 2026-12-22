"use client";
import { useState } from "react";
import { PenLine, LockKeyhole } from "lucide-react";
import { PortalForm } from "@/components/customer-portal/forms";
import { checkout } from "./actions";
import s from "./signature.module.css";

export function Signature({
  id,
  hash,
  period,
}: {
  id: string;
  hash: string;
  period: string;
}) {
  const [name, setName] = useState("");
  return (
    <>
      <h2>
        <PenLine size={19} aria-hidden />
        Assinatura eletrônica
      </h2>
      <p className={s.note}>
        Digite seu nome como consta no documento de identificação.
      </p>
      <PortalForm
        action={checkout.bind(null, id)}
        label="Assinar e confirmar contratação"
      >
        <input type="hidden" name="operation" value="accept" />
        <input type="hidden" name="hash" value={hash} />
        <label>
          Nome completo
          <input
            name="signerName"
            autoComplete="name"
            maxLength={160}
            required
            pattern=".*\S\s+\S.*"
            title="Informe nome e sobrenome"
            placeholder="Nome e sobrenome"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className={s.preview} aria-hidden="true">
          <span>{name.trim() || "Sua assinatura"}</span>
          <small>Prévia da assinatura</small>
        </div>
        <label className="portal-check">
          <input type="checkbox" required name="terms" />
          Li o contrato e concordo em assiná-lo eletronicamente.
        </label>
        <label className="portal-check">
          <input type="checkbox" required name="commitment" />
          Estou ciente {period} e das condições de cancelamento.
        </label>
      </PortalForm>
      <p className={s.foot}>
        <LockKeyhole size={15} aria-hidden />O nome, a conta, a data, a hora e o
        IP serão registrados com esta versão do contrato.
      </p>
    </>
  );
}
