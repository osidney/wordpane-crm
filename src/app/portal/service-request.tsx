"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowLeft, ArrowUpRight, Headphones, Link2, MessageSquareText, MessagesSquare, Package } from "lucide-react";
import { PortalForm } from "@/components/customer-portal/forms";
import type { SupportOption } from "@/server/customer-portal/services";
import { openRequest } from "./actions";

export function ServiceRequest({ services, initial, children, hasServices }: {
  services: SupportOption[];
  initial?: string;
  children: ReactNode;
  hasServices: boolean;
}) {
  const [id, setId] = useState(initial ?? "");
  const selected = services.find(row => row.id === id);
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const choices = [...services, { id: "", name: "Assunto geral", state: "active" }];

  return <div className="portal-stack ps-request">
    <Link className="portal-inline" href="/portal?guia=solicitacoes"><ArrowLeft size={16}/>Voltar às solicitações</Link>
    <header className="ps-title">
      <div><h1>Nova solicitação</h1>
        <p>{services.length ? "Escolha o serviço relacionado ao seu pedido." : "Envie uma mensagem para a equipe de atendimento."}</p>
      </div>
    </header>
    <div className="ps-grid">
      <section className="portal-section ps-card">
        <h2><MessageSquareText/>Como podemos ajudar?</h2>
        <PortalForm action={openRequest} label="Enviar solicitação">
          {services.length > 0 && <div className="ps-choices" role="radiogroup" aria-label="Serviço">
            {choices.map(option => <label key={option.id} className="ps-choice" data-selected={id === option.id}>
              {option.id ? <Package aria-hidden/> : <MessagesSquare aria-hidden/>}
              <span>{option.name}{option.state === "paused" && <small> · Pausado</small>}</span>
              <input required type="radio" name="leadId" value={option.id} checked={id === option.id} onChange={() => setId(option.id)}/>
            </label>)}
          </div>}
          {id && !selected && <p role="alert">Este serviço não está disponível. Selecione outra opção para enviar.</p>}
          <label>Assunto<input name="title" required minLength={3} maxLength={140} placeholder="Resumo do pedido" value={subject} onChange={e => setSubject(e.target.value)}/></label>
          <label>Mensagem<textarea aria-label="Como podemos ajudar?" name="body" required rows={6} maxLength={6000} placeholder="Descreva o que precisa e quando começou." value={body} onChange={e => setBody(e.target.value)}/></label>
          {children}
        </PortalForm>
      </section>
      <aside className="portal-stack" aria-live="polite">
        <section className="ps-team">
          <span><Headphones/>Equipe responsável</span>
          <h2>Atendimento</h2>
          <p>{selected ? "A equipe receberá sua mensagem com a identificação do serviço selecionado." : "Dúvidas comerciais ou pedidos que envolvem mais de um serviço."}</p>
        </section>
        <section className="portal-section ps-card">
          <h2><Link2/>Vínculo da solicitação</h2>
          <div className="ps-context">
            <strong>{selected?.name || "Assunto geral"}</strong>
            <p>Acompanhe a resposta em <b>Solicitações</b> no portal.</p>
            {hasServices && <Link className="portal-inline" href={"/portal?guia=servicos" + (selected ? "&servico=" + encodeURIComponent(selected.id) : "")}>
              {selected ? "Ver serviço" : "Ver meus serviços"} <ArrowUpRight size={16}/>
            </Link>}
          </div>
        </section>
      </aside>
    </div>
  </div>;
}
