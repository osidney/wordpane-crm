"use client";
import { useEffect, useState } from "react";
import {
  Mail,
  PanelsTopLeft,
  RefreshCw,
  UserPlus,
  MessageSquareText,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { RegistrationLink } from "@/components/contacts/registration-link";
import {
  accessProfiles,
  type AccessRole,
  type PortalCard,
} from "@/lib/portal-conversation";
import type { ConversationDto } from "@/lib/types";
import { formFieldClass } from "@/components/ui/form-field";

const labels = {
  active: "Ativo",
  available: "Sem acesso",
  review: "Revisar",
  missing: "Sem e-mail",
};
export function PortalAccess({
  conversation,
  edit,
  onDraft,
}: {
  conversation: ConversationDto;
  edit: () => void;
  onDraft?: (text: string) => void;
}) {
  const [data, set] = useState<PortalCard>();
  const [role, choose] = useState<AccessRole>("support");
  const [refresh, reload] = useState(0);
  const [status, tell] = useState("");
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  const [review, open] = useState(false);
  const [verified, check] = useState(false);
  const path =
    "/api/conversations/" +
    encodeURIComponent(conversation.id) +
    "/portal-access";
  useEffect(() => {
    const c = new AbortController();
    fetch(path, { signal: c.signal, cache: "no-store" })
      .then(async (r) => {
        if (r.status === 403 || r.status === 404) return;
        if (!r.ok) throw Error();
        const result: PortalCard = await r.json();
        if (c.signal.aborted) return;
        set(result);
        choose(
          result.role ?? (result.intent === "finance" ? "finance" : "support"),
        );
        fail(false);
      })
      .catch(() => {
        if (!c.signal.aborted) fail(true);
      });
    return () => c.abort();
  }, [path, refresh]);
  if (failed)
    return (
      <Button variant="outline" size="sm" onClick={() => reload((x) => x + 1)}>
        Recarregar acesso ao portal
      </Button>
    );
  if (!data) return null;
  const active = data.status === "active";
  const available = data.status === "available";
  const current = data;
  const profile = accessProfiles[role];
  async function save() {
    if (!verified || busy) return;
    wait(true);
    try {
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contactId: conversation.contact.id,
          email: current.email,
          action: active ? "resend" : "create",
          role,
          verified,
        }),
      });
      const result = await r.json();
      if (!r.ok) {
        tell(
          result.error?.message ||
            "Verifique o acesso antes de tentar novamente.",
        );
        set(undefined);
        reload((x) => x + 1);
        return;
      }
      set({ ...current, status: "active", role });
      tell(
        result.delivered
          ? "Convite enviado por e-mail. Nenhuma mensagem foi enviada pelo WhatsApp."
          : "O acesso está ativo, mas o envio do convite falhou. Confira o SMTP e reenvie.",
      );
    } catch {
      tell("O envio não foi confirmado. Confira o acesso antes de repetir.");
      set(undefined);
      reload((x) => x + 1);
    } finally {
      wait(false);
      open(false);
      check(false);
    }
  }
  return (
    <section
      aria-label="Acesso ao portal"
      className="grid min-w-0 gap-3 rounded-xl border bg-card p-3 text-sm [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="flex items-center gap-2 font-semibold">
          <PanelsTopLeft size={16} />
          Portal do cliente
        </h4>
        <span className="rounded-full bg-subtle px-2 py-1 text-xs">
          {labels[data.status]}
        </span>
      </div>
      {data.intent && !active && (
        <p className="rounded-lg bg-brand-tint p-2 text-xs text-brand-text">
          <Sparkles className="mr-1 inline" size={14} />A última mensagem sugere
          uma dúvida de acesso. Confira o perfil antes de convidar.
        </p>
      )}
      {data.email && (
        <div className="grid gap-1">
          <span className="text-xs text-text-2">E-mail do cadastro</span>
          {data.email}
        </div>
      )}
      {data.status === "missing" && (
        <>
          <p className="text-xs text-text-2">
            Complete o cadastro com o e-mail do cliente.
          </p>
          <Button variant="outline" size="sm" onClick={edit}>
            Editar contato
          </Button>
          <RegistrationLink
            id={conversation.contact.id}
            phone={conversation.contact.phone}
            onDraft={onDraft}
            expandable
          />
        </>
      )}
      {data.status === "review" && (
        <p>
          Revise o vínculo no Portal do cliente antes de conceder acesso. Nenhum
          perfil será alterado aqui.
        </p>
      )}
      {(active || available) && (
        <>
          {active ? (
            <b>{profile.label}</b>
          ) : (
            <label className="grid gap-2 font-medium">
              Perfil de acesso
              <select
                className={formFieldClass + " min-w-0 w-full"}
                value={role}
                onChange={(e) => choose(e.target.value as AccessRole)}
              >
                {Object.entries(accessProfiles).map(([k, v]) => (
                  <option value={k} key={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="text-xs text-text-2">{profile.description}</p>
          {data.ready ? (
            <Button
              size="sm"
              variant={active ? "outline" : "default"}
              onClick={() => {
                check(false);
                open(true);
              }}
            >
              {active ? <RefreshCw size={15} /> : <UserPlus size={15} />}
              {active ? "Reenviar convite" : "Revisar convite"}
            </Button>
          ) : (
            <p className="text-xs text-text-2">
              Configure o envio de e-mails do CRM para convidar.
            </p>
          )}
          {active &&
            (onDraft ? (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  onDraft(
                    "Olá! Acesse seu portal em " +
                      data.url +
                      " e solicite um código pelo e-mail cadastrado. Não compartilhe o código.",
                  )
                }
              >
                <MessageSquareText size={15} />
                Preparar mensagem
              </Button>
            ) : (
              <p className="text-xs text-text-2">
                O aviso pelo WhatsApp fica disponível com a janela de resposta
                aberta.
              </p>
            ))}
        </>
      )}
      {status && (
        <p role="status" className="rounded-lg border p-2 text-xs">
          {status}
        </p>
      )}
      {review && (
        <CrmDialog
          title={active ? "Reenviar convite" : "Revisar acesso"}
          icon={Mail}
          onClose={() => open(false)}
          busy={busy}
          footer={
            <>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => open(false)}
              >
                Cancelar
              </Button>
              <Button disabled={!verified || busy} onClick={save}>
                {busy
                  ? "Enviando…"
                  : active
                    ? "Reenviar por e-mail"
                    : "Criar acesso e convidar"}
              </Button>
            </>
          }
        >
          <div className="grid gap-4 text-sm [overflow-wrap:anywhere]">
            <div>
              <b>{conversation.contact.name}</b>
              <p>{data.email}</p>
            </div>
            <div className="rounded-xl bg-subtle p-3">
              <b>{profile.label}</b>
              <p>{profile.description}</p>
            </div>
            <p>
              O convite será enviado por e-mail. O cliente recebe um código ao
              entrar. Você pode preparar o aviso pelo WhatsApp depois.
            </p>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-brand"
                checked={verified}
                onChange={(e) => check(e.target.checked)}
              />
              Confirmei a identidade do cliente, o e-mail e a autorização para
              esse perfil.
            </label>
          </div>
        </CrmDialog>
      )}
    </section>
  );
}
