"use client";

import { useActionState, useState, type ReactNode } from "react";
import { ArrowRight, KeyRound, Mail } from "lucide-react";
import { requestCode, verifyCode, type PortalFormState } from "@/app/portal/actions";

export function Feedback({ state }: { state: PortalFormState }) {
  if (state.error) return <p className="portal-feedback portal-error" role="alert">{state.error}</p>;
  if (state.notice) return <p className="portal-feedback" role="status">{state.notice}</p>;
  return null;
}

export function PortalForm({ action, children, label }: {
  action: (state: PortalFormState, data: FormData) => Promise<PortalFormState>;
  children?: ReactNode;
  label: string;
}) {
  const [state, submit, pending] = useActionState(action, {});
  return <form action={submit} className="portal-form space-y-3">
    <fieldset disabled={pending}>{children}</fieldset>
    <Feedback state={state} />
    <button className="portal-button rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground" disabled={pending}>{pending ? "Salvando…" : label}</button>
  </form>;
}

export function PortalLogin({ requestId, checkin, tab, contract, course, lesson }: { course?: string; lesson?: string; requestId?: string; checkin?: string; tab?: string; contract?: string }) {
  const [request, issue, sending] = useActionState(requestCode, {});
  const [verification, verify, verifying] = useActionState(verifyCode, {});
  const [editing, setEditing] = useState(false);
  if (request.email && !editing) return <>
    <h2>Confira seu e-mail</h2>
    <p>Código de acesso para <strong>{request.email}</strong></p>
    <form action={verify} className="portal-form">
      <input type="hidden" name="email" value={request.email} />
      <input type="hidden" name="checkin" value={checkin ?? ""} />
      <input type="hidden" name="course" value={course ?? ""} />
      <input type="hidden" name="lesson" value={lesson ?? ""} />
      <input type="hidden" name="tab" value={tab ?? ""} />
      <input type="hidden" name="contract" value={contract ?? ""} />
      <input type="hidden" name="requestId" value={requestId ?? ""} />
      <label>Código de acesso
        <span className="portal-input-icon"><KeyRound size={17} aria-hidden /><input name="code" inputMode="numeric" autoComplete="one-time-code" placeholder="000000" pattern="[0-9]{6}" maxLength={6} required /></span>
      </label>
      <Feedback state={verification.error ? verification : request} />
      <button className="portal-button" disabled={verifying}>{verifying ? "Verificando…" : "Entrar no portal"} <ArrowRight size={16} aria-hidden /></button>
    </form>
    <div className="portal-login-links">
      <button type="button" className="portal-text-button" onClick={() => setEditing(true)}>Alterar e-mail</button>
      <form action={issue}>
        <input type="hidden" name="email" value={request.email} />
        <button className="portal-text-button" disabled={sending}>{sending ? "Enviando…" : "Reenviar código"}</button>
      </form>
    </div>
  </>;
  return <>
    <h2>Acesse seu portal</h2>
    <p>Use o endereço de e-mail que recebeu o convite da empresa.</p>
    <form action={data => { setEditing(false); issue(data); }} className="portal-form">
      <label>E-mail
        <span className="portal-input-icon"><Mail size={17} aria-hidden /><input name="email" type="email" autoComplete="email" placeholder="voce@empresa.com.br" defaultValue={request.email} maxLength={254} required /></span>
      </label>
      <Feedback state={request} />
      <button className="portal-button" disabled={sending}>{sending ? "Enviando…" : "Receber código"} <ArrowRight size={16} aria-hidden /></button>
    </form>
  </>;
}
