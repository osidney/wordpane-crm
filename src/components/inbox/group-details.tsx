"use client";

import { Bell, ChevronDown, ChevronRight, RefreshCw, Search, StickyNote, UserRound, UsersRound } from "lucide-react";
import { useId, useMemo, useState, type ReactNode } from "react";
import { silenciarConversa, useConversaSilenciada, useSomCategoria } from "@/components/avisos-de-mensajes";
import panel from "@/components/customer-panel.module.css";
import { CreateLinkedTask } from "@/components/tasks/create-linked-task";
import { RegistrationLink } from "@/components/contacts/registration-link";
import { salesAction,Snooze } from "@/components/pipeline/sales-tools";
import { ChatAgenda } from "./chat-agenda";
import { ArchiveAction } from "./archive-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { ConversationDto } from "@/lib/types";
import { mentionNumber } from "@/lib/whatsapp-group-mentions";
import { ConversationContactIdentity } from "./conversation-contact-identity";
import type { useGroupParticipants } from "./group-mentions";
import styles from "./contact-panel.module.css";

const normalize = (text: string) => text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
const collator = new Intl.Collator("pt-BR", { sensitivity: "base" });

export function GroupDetails({ conversation, assignment, visibility, directory, agenda, onRefresh, onLeave, onNote, onClose }: {
  conversation: ConversationDto;
  assignment: ReactNode;
  visibility: ReactNode;
  directory: ReturnType<typeof useGroupParticipants>;
  agenda?:boolean; onRefresh:()=>void; onLeave:()=>void;
  onNote?: () => void;
  onClose: () => void;
}) {
  const title = useId();
  const [resuming,setResuming]=useState(false);
  const [failed,setFailed]=useState(false);
  const [participant,setParticipant]=useState("");
  async function resume(){
    setResuming(true);setFailed(false);
    try{await salesAction({action:"dismiss",conversation:conversation.id});onRefresh();}
    catch{setFailed(true);}
    finally{setResuming(false);}
  }
  const [query, setQuery] = useState("");
  const muted = useConversaSilenciada(conversation.id);
  const groupSounds = useSomCategoria(true);
  const people = useMemo(() => {
    return directory.people?.map(person => ({
      id: person.id, contactId:person.contactId,
      name: person.name ?? directory.names?.get(mentionNumber(person.id)) ?? "Participante",
      phoneSuffix: person.aliases.find(alias => alias.endsWith("@s.whatsapp.net"))?.split("@")[0]?.slice(-6),
    })).sort((a, b) => collator.compare(a.name, b.name));
  }, [directory.people, directory.names]);
  const term = normalize(query.trim());
  const filtered = people?.filter(person => normalize(person.name).includes(term) || person.phoneSuffix?.endsWith(term));

  return (
    <aside className="flex h-full flex-col font-sans" aria-labelledby={title}>
      <header className={panel.header}>
        <h3 id={title} className={panel.heading}>
          <span className={panel.headingIcon}><UsersRound size={17} aria-hidden /></span>
          Detalhes do grupo
        </h3>
        <button type="button" onClick={onClose} aria-label="Ocultar painel" className={panel.close}>
          <ChevronRight size={16} aria-hidden />
        </button>
      </header>

      <div className={`${panel.body} ${styles.body}`}>
        <section className={styles.contactCard} aria-label="Identificação do grupo">
          <div className={`crm-brand-band ${styles.groupIdentity}`}>
            <ConversationContactIdentity conversation={conversation} inDetails nameClassName={panel.name} phoneClassName="crm-band-muted" />
          </div>
        </section>

        {onNote && <section aria-label="Ações do grupo">
          <h4 className={styles.sectionTitle}>Ações rápidas</h4>
          <div className={`${panel.offerActions} ${panel.alignedActions} ${styles.quick}`}>
            {agenda && <ChatAgenda group sidebar whatsapp allowAudio={conversation.composer.media} target={{conversationId:conversation.id}} contactId={conversation.contact.id} name={conversation.contact.name} onSent={onRefresh}/>}
            {conversation.postponedUntil ? <button type="button" className={panel.offerAction} disabled={resuming} onClick={resume}>Retomar agora</button>
              : !conversation.archived && <Snooze id={conversation.id} onSaved={onLeave}/>}
            <CreateLinkedTask kind="conversation" id={conversation.id} title={"Acompanhar "+conversation.contact.name} className={panel.offerAction}/>
          </div>
          {failed&&<p role="alert">Não foi possível retomar o grupo.</p>}
          <details className="mt-3">
            <summary className={panel.disclosure}>Solicitar dados de participante</summary>
            <div className="mt-2 grid min-w-0 gap-2 text-sm">
              <p>O link é individual. Envie no privado para o participante.</p>
              {people?.some(p=>p.contactId)?<select className="w-full min-w-0 rounded-lg border bg-card p-2" aria-label="Participante cadastrado" value={participant} onChange={e=>setParticipant(e.target.value)}>
                <option value="">Selecione um contato</option>
                {people.filter(p=>p.contactId).map(p=><option key={p.id} value={p.contactId}>{p.name} · final {p.phoneSuffix}</option>)}
              </select>:<p className="text-xs text-muted-foreground">Disponível para participantes identificados com contato individual nesta conta do WhatsApp.</p>}
              {participant&&people?.some(p=>p.contactId===participant)&&<RegistrationLink key={participant} id={participant} actionClassName={panel.offerAction}/>}
            </div>
          </details>
          <div className="mt-3 grid gap-2 border-t pt-3">
            <h4 className={styles.sectionTitle}>Gerenciar conversa</h4>
            <ArchiveAction withText target={{conversationId:conversation.id}} archived={conversation.archived} onDone={onLeave}/>
            <p className="text-xs text-muted-foreground">Uma nova mensagem recebida reabre a conversa. Você continua no grupo.</p>
          </div>
        </section>}

        <section aria-label="Equipe e acesso">
          <h4 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}><UserRound size={16} aria-hidden /></span>
            Equipe e acesso
          </h4>
          <div className="mt-3 grid min-w-0 gap-2">
            <div className="grid min-w-0 gap-1.5">
              <p className={styles.assignmentLabel}>Responsável pelo atendimento</p>
              {assignment}
            </div>
            {visibility}
          </div>
        </section>

        <details>
          <summary className={`${panel.disclosure} ${styles.summary}`}>
            <span className={styles.sectionIcon}><UsersRound size={16} aria-hidden /></span>
            <span className="min-w-0 flex-1">Participantes</span>
            {directory.available && people && <span className="text-xs tabular-nums text-muted-foreground">{people.length}</span>}
            <ChevronDown size={15} aria-hidden />
          </summary>
          <div className={styles.expanded}>
            {directory.available && !!people?.length ? <>
              <label className="relative block">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} aria-hidden />
                <Input aria-label="Buscar participante" placeholder="Buscar participante" value={query}
                  onChange={event => setQuery(event.target.value)} className="pl-8" />
              </label>
              {filtered?.length ? <ul className="mt-2 max-h-56 divide-y overflow-y-auto" aria-label="Lista de participantes">
                {filtered.map(person => <li key={person.id} className="flex min-w-0 items-center gap-2 py-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                    <UserRound size={14} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 break-words text-sm">{person.name}</span>
                  {person.phoneSuffix && <span className="shrink-0 text-xs tabular-nums text-muted-foreground">Final {person.phoneSuffix}</span>}
                </li>)}
              </ul> : <p className="mt-2 text-sm text-muted-foreground">Nenhum participante encontrado.</p>}
            </> : <p role="status" className="text-sm text-muted-foreground">
              {directory.available === undefined ? "Carregando participantes…" : directory.available
                ? "A conexão retornou uma lista vazia." : "A conexão está com a lista de participantes indisponível."}
            </p>}
            <Button type="button" size="sm" variant="outline" className="mt-2" disabled={directory.available === undefined} onClick={directory.refresh}>
              <RefreshCw size={14} aria-hidden /> {directory.available === false ? "Tentar novamente" : "Atualizar participantes"}
            </Button>
          </div>
        </details>

        <section aria-label="Notificações e notas">
          <h4 className={styles.sectionTitle}>
            <span className={styles.sectionIcon}><Bell size={16} aria-hidden /></span>
            Notificações e notas
          </h4>
          <div className="mt-3 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium">Silenciar grupo</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{groupSounds
                ? "Preferência deste navegador." : "O som de grupos está desativado neste navegador."}</p>
            </div>
            <Switch size="sm" label="Silenciar grupo" checked={muted}
              onCheckedChange={checked => silenciarConversa(conversation.id, checked)} />
          </div>
          {onNote && <Button type="button" size="sm" variant="outline" className="mt-3 w-full justify-start" onClick={onNote}>
            <StickyNote size={15} aria-hidden /> Escrever nota interna
          </Button>}
        </section>
      </div>
    </aside>
  );
}
