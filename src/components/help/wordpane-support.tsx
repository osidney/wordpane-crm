"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, Check, CircleHelp, Copy, ExternalLink, Headset,
  MessageCircleReply, ShieldCheck,
} from "lucide-react";
import { BusinessSection, BusinessWorkspace } from "@/components/ui/business-workspace";
import { Button, buttonVariants } from "@/components/ui/button";
import { formFieldClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Textarea } from "@/components/ui/textarea";
import {
  impacts, supportDraft, supportTypes,
  type SupportDestination, type SupportDraft, type SupportRequest,
} from "@/lib/wordpane-support";

function External({ href, label, primary = false }: { href: string; label: string; primary?: boolean }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className={buttonVariants({ variant: primary ? "default" : "outline", className: "h-auto min-h-10 whitespace-normal text-center" })}>
      {label}
      <ExternalLink size={15} className="shrink-0" aria-hidden />
      <span className="sr-only"> (nova aba)</span>
    </a>
  );
}

function CopyField({ label, text, rows }: { label: string; text: string; rows: number }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<"copied" | "manual">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus("manual");
    }
  }
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{label}</strong>
        <Button type="button" size="sm" variant="outline" onClick={copy}>
          {status === "copied" ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
          Copiar {label.toLowerCase()}
        </Button>
      </div>
      <textarea className={formFieldClass} ref={field} aria-label={label} rows={rows} value={text} readOnly />
      <span role="status" className="text-xs text-text-2 empty:hidden">
        {status === "manual" && "Use a opção Copiar do dispositivo com o texto selecionado."}
        {status === "copied" && "Texto copiado. Cole no campo correspondente antes de copiar outro texto."}
      </span>
    </div>
  );
}

function FollowUp({ destination, owner }: { destination: SupportDestination; owner: boolean }) {
  if (destination.kind === "area") {
    return (
      <BusinessSection title="Meus chamados">
        <p>Já pediu ajuda sobre este assunto? Abra o chamado existente para continuar a conversa.</p>
        <External href={destination.history} label="Ver histórico e respostas" />
        <External href={destination.waiting} label="Aguardando minha resposta" />
        <p className="flex items-start gap-2 border-t pt-4 text-text-2">
          <MessageCircleReply size={18} aria-hidden className="mt-0.5 shrink-0" />
          Responda no próprio chamado. Quando estiver tudo certo, escolha “Encerrar chamado”.
        </p>
        <p className="text-xs text-text-2">
          Entre na Área de clientes como titular ou com o perfil Suporte ou Operações.
          Sem acesso, peça ao responsável pela conta que encaminhe seu pedido.
        </p>
      </BusinessSection>
    );
  }
  return (
    <BusinessSection title="Onde pedir ajuda">
      {destination.kind === "channel" ? (
        <>
          <p>Use o canal indicado pela sua empresa para pedir ajuda e acompanhar o retorno da equipe.</p>
          <External href={destination.url} label="Acessar canal de ajuda" />
        </>
      ) : (
        <>
          <p>O canal de ajuda está indisponível. Copie o pedido e encaminhe ao responsável pelo CRM para combinar como acompanhar a resposta.</p>
          {owner && (
            <Link className="font-semibold text-brand-text hover:underline" href="/settings/branding?aba=login" target="_blank" rel="noopener noreferrer">
              Configurar “Ajuda e suporte” no login do CRM
            </Link>
          )}
        </>
      )}
    </BusinessSection>
  );
}

export function CrmSupport({ destination, context, owner }: {
  destination: SupportDestination;
  context: string;
  owner: boolean;
}) {
  const [input, setInput] = useState<SupportRequest>({
    type: supportTypes[0], impact: impacts[0], subject: "", message: "", context: false,
  });
  const [draft, setDraft] = useState<SupportDraft>();
  const [error, setError] = useState("");
  const area = destination.kind === "area";
  function review(event: FormEvent) {
    event.preventDefault();
    const result = supportDraft(input, context);
    if ("error" in result) {
      setError(result.error);
      return;
    }
    setError("");
    setDraft(result);
  }

  return (
    <BusinessWorkspace>
      <PageHeader icon={Headset} title="Suporte do CRM"
        description={area ? "Prepare seu pedido aqui e acompanhe as respostas na Área de clientes." : "Prepare um pedido de ajuda para o responsável pelo CRM."}
        actions={
          <>
            <Button variant="outline" onClick={() => window.dispatchEvent(new Event("wp:help"))}>
              <CircleHelp size={16} aria-hidden />Central de ajuda
            </Button>
            {area && <a href={destination.history} target="_blank" rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", className: "xl:hidden" })}>
              Meus chamados<ExternalLink size={15} aria-hidden />
            </a>}
          </>
        }
      />
      <div className="grid items-start gap-4 text-sm leading-relaxed xl:grid-cols-[minmax(0,1fr)_minmax(18rem,0.48fr)]">
        {draft ? (
          <BusinessSection title="2. Revise e encaminhe o pedido">
            <p tabIndex={-1} ref={(node) => { node?.focus(); }}>
              {area
                ? "Abra o formulário em outra aba. Confira a empresa, cole um campo de cada vez e clique em “Abrir chamado” para confirmar o envio."
                : "Confira o texto e copie o pedido para encaminhá-lo ao responsável pelo atendimento."}
            </p>
            {area ? (
              <>
                <CopyField label="Assunto" text={draft.subject} rows={2} />
                <CopyField label="Descrição" text={draft.description} rows={9} />
              </>
            ) : <CopyField label="Pedido" text={draft.subject + "\n\n" + draft.description} rows={10} />}
            <p className="text-xs text-text-2">Este rascunho fica só nesta tela. Nada foi enviado pelo CRM.</p>
            <div className="flex flex-wrap justify-between gap-2 border-t pt-4">
              <Button variant="outline" onClick={() => setDraft(undefined)}>
                <ArrowLeft size={16} aria-hidden />Editar pedido
              </Button>
              {area && <External primary href={destination.create} label="Ir para o formulário" />}
              {destination.kind === "channel" && <External primary href={destination.url} label="Ir para o canal de ajuda" />}
            </div>
          </BusinessSection>
        ) : (
          <BusinessSection title="1. Conte o que aconteceu">
            <form className="grid min-w-0 gap-4" autoComplete="off" onSubmit={review} onChange={() => setError("")}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1.5 font-semibold">
                  Tipo de pedido
                  <select className={formFieldClass} value={input.type}
                    onChange={(e) => setInput({ ...input, type: supportTypes[e.target.selectedIndex]! })}>
                    {supportTypes.map((type) => <option key={type}>{type}</option>)}
                  </select>
                </label>
                <label className="grid min-w-0 gap-1.5 font-semibold">
                  Impacto no trabalho
                  <select className={formFieldClass} value={input.impact}
                    onChange={(e) => setInput({ ...input, impact: impacts[e.target.selectedIndex]! })}>
                    {impacts.map((impact) => <option key={impact}>{impact}</option>)}
                  </select>
                </label>
              </div>
              <label className="grid min-w-0 gap-1.5 font-semibold">
                Assunto
                <Input required minLength={2} maxLength={140} value={input.subject} className="font-normal"
                  placeholder="Ex. As mensagens pararam de chegar"
                  onChange={(e) => setInput({ ...input, subject: e.target.value })} />
              </label>
              <label className="grid min-w-0 gap-1.5 font-semibold">
                Descrição
                <Textarea required minLength={2} maxLength={5000} rows={5} value={input.message} className="font-normal"
                  placeholder="O que você queria fazer? Em qual tela? Conte quando começou, o que aconteceu e o que já tentou."
                  onChange={(e) => setInput({ ...input, message: e.target.value })} />
              </label>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1 size-4 shrink-0" checked={input.context}
                  onChange={(e) => setInput({ ...input, context: e.target.checked })} />
                <span>Incluir contexto técnico <strong className="block text-xs text-text-2">{context}</strong></span>
              </label>
              <p className="flex items-start gap-2 rounded-xl bg-subtle p-3 text-xs text-text-2">
                <ShieldCheck size={17} aria-hidden className="shrink-0" />
                Não inclua senhas, tokens, links ou dados de clientes. O texto fica só nesta tela até você copiá-lo.
              </p>
              {error && <p role="alert" className="text-sm font-semibold text-destructive">{error}</p>}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                {area && <External href={destination.create} label="Ir direto ao formulário" />}
                <Button type="submit" className="sm:ml-auto">Revisar pedido<ArrowRight size={16} aria-hidden /></Button>
              </div>
            </form>
          </BusinessSection>
        )}
        <FollowUp destination={destination} owner={owner} />
      </div>
    </BusinessWorkspace>
  );
}
