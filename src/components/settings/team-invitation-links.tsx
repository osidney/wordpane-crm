"use client";

import { useRef, useState } from "react";
import { Check, Clock, Copy, Link2, RefreshCw, Unlink } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ProfileAssignment } from "@/lib/auth/access-profiles";
import styles from "./team.module.css";

export type LinkInvite = {
  id: string;
  name: string;
  email: string;
  expiresAt: string;
  assignment?: ProfileAssignment;
};
export type IssuedLink = Omit<LinkInvite, "id"> & { url: string };
export type LinkAction = { invite: LinkInvite; type: "renew" | "revoke" };

const endpoint = "/api/settings/team/invitations";

export async function listLinkInvites(): Promise<LinkInvite[]> {
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) throw new Error("Não foi possível carregar os convites por link.");
  return (await response.json()).invitations;
}

async function updateLink(method: "POST" | "DELETE", body: object) {
  const response = await fetch(endpoint, {
    method,
    cache: "no-store",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message ?? "Não foi possível atualizar o convite.");
  }
  return response;
}

export async function issueLink(contact: Pick<LinkInvite, "name" | "email" | "assignment"> & { id?: string }): Promise<IssuedLink> {
  const { id, name, email, assignment } = contact;
  const response = await updateLink("POST", id ? { id } : { name, email, assignment });
  const { url, expiresAt } = await response.json();
  return { name, email, url, expiresAt };
}

export function inviteDate(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function LinkConfirmation({ action, onClose, onSuccess }: {
  action: LinkAction;
  onClose: () => void;
  onSuccess: (link?: IssuedLink) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { invite, type } = action;
  const renew = type === "renew";

  async function submit() {
    setBusy(true);
    setError("");
    try {
      if (renew) onSuccess(await issueLink(invite));
      else {
        await updateLink("DELETE", { id: invite.id });
        onSuccess();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível atualizar o convite.");
      setBusy(false);
    }
  }

  return (
    <ConfirmActionDialog
      title={renew ? "Gerar novo link?" : "Revogar convite?"}
      icon={renew ? RefreshCw : Unlink}
      confirmLabel={renew ? "Gerar novo link" : "Revogar convite"}
      confirmVariant={renew ? "default" : "destructive"}
      tone={renew ? "warning" : "danger"}
      subject={invite.name + " · " + invite.email}
      cancelLabel="Cancelar"
      busy={busy}
      error={error}
      onConfirm={submit}
      onClose={onClose}
    >
      {renew
        ? "O link anterior deixará de funcionar imediatamente. Compartilhe o novo link apenas com a pessoa convidada."
        : "O link deixará de funcionar imediatamente. Para permitir o cadastro depois, crie outro convite."}
    </ConfirmActionDialog>
  );
}

export function IssuedLinkDialog({ link, onClose }: { link: IssuedLink; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<"copied" | "manual">();

  async function copy() {
    try {
      await navigator.clipboard.writeText(link.url);
      setResult("copied");
    } catch {
      input.current?.focus();
      input.current?.select();
      setResult("manual");
    }
  }

  return (
    <CrmDialog
      icon={Link2}
      title="Link de convite"
      description="Copie agora. Depois de fechar, você poderá gerar outro link na aba Convites."
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>Concluir</Button>
          <Button type="button" data-dialog-autofocus onClick={() => void copy()}>
            {result === "copied" ? <Check size={16} /> : <Copy size={16} />}
            Copiar link
          </Button>
        </>
      }
    >
      <div className="grid min-w-0 gap-4 text-sm">
        <div className={styles.linkRecipient}>
          <strong>{link.name}</strong>
          <span>{link.email}</span>
          <span><Clock size={14} aria-hidden />Uso único · Válido até {inviteDate(link.expiresAt)}</span>
        </div>
        <div className="min-w-0 space-y-2">
          <Label htmlFor="invite-link">Link de convite</Label>
          <Input
            id="invite-link"
            autoComplete="off"
            readOnly
            ref={input}
            value={link.url}
            onFocus={(event) => event.currentTarget.select()}
          />
          {result && (
            <p className="text-xs font-medium text-brand-text" role="status">
              {result === "copied"
                ? "Link copiado."
                : "Use a opção Copiar do dispositivo para copiar o link selecionado."}
            </p>
          )}
        </div>
        <p className="text-text-2">
          Compartilhe apenas com a pessoa convidada. Quem receber este link poderá
          editar o nome e o e-mail e criar uma conta de membro.
        </p>
      </div>
    </CrmDialog>
  );
}
