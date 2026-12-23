"use client";
import { createContext, useContext, useState } from "react";
import { CirclePause, CirclePlay, Users } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import { Portrait } from "@/components/agent/portrait";
import { PhotoOverlay } from "@/components/avatar";
import { initials } from "@/lib/utils";
import {
  attendant,
  author,
  emptyCare,
  type IdentityMap,
  type Person,
} from "@/lib/inbox-care";
import type { ConversationDto, MessageDto } from "@/lib/types";

export const CareContext = createContext({
  members: {} as IdentityMap,
  info: emptyCare,
});
function Badge({
  person: p,
  compact = false,
  inList = false,
}: {
  person: Person;
  compact?: boolean;
  inList?: boolean;
}) {
  const label = p.name + " · " + p.kind;
  return (
    <span
      className="inline-flex min-w-0 max-w-full items-center gap-1.5 align-middle text-[11px] font-medium text-text-2"
      title={label}
    >
      <span
        className={
          "relative grid shrink-0 place-items-center overflow-hidden rounded-full bg-brand-tint font-semibold text-brand-text " +
          (compact ? "size-7" : "size-5 text-[9px]")
        }
        aria-hidden
      >
        {initials(p.name)}
        {p.photo ? (
          <PhotoOverlay src={p.photo} />
        ) : p.template ? (
          <Portrait
            policy={{ template: p.template }}
            className="absolute inset-0 rounded-full"
          />
        ) : null}
      </span>
      <span
        className={
          compact
            ? "sr-only 2xl:not-sr-only 2xl:max-w-32 2xl:leading-4"
            : inList ? "truncate max-md:whitespace-normal max-md:[overflow-wrap:anywhere]" : "truncate"
        }
      >
        {compact ? <span className="block truncate text-xs font-semibold text-text">{p.name}</span> : p.name}
        {!(p.name === "Sem responsável" && p.kind === "Responsável") && (
          compact ? (
            <span className="flex items-center gap-1">
              <span aria-hidden className={"size-1.5 shrink-0 rounded-full " + (p.kind === "IA pausada" ? "bg-amber-500" : "bg-current")} />
              <span className="truncate">{p.kind}</span>
            </span>
          ) : <span className={inList && p.kind === "Responsável" ? "hidden md:inline" : inList ? "whitespace-nowrap" : undefined}> · {p.kind}</span>
        )}
      </span>
      {inList && p.kind === "IA pausada" && <CirclePause aria-hidden size={14} className="shrink-0 md:hidden" />}
      {inList && p.kind === "IA atendendo" && <CirclePlay aria-hidden size={14} className="shrink-0 text-brand-text md:hidden" />}
    </span>
  );
}
export function Attendant({
  conversation: c,
}: {
  conversation: ConversationDto;
}) {
  const { members, info } = useContext(CareContext);
  return <Badge inList person={attendant(c, members[c.assigneeId ?? ""], info)} />;
}
export function MessageAuthor({ message }: { message: MessageDto }) {
  const { members, info } = useContext(CareContext);
  const p = author(message, members, info);
  return p ? (
    <span className="mb-1 block">
      <Badge person={p} />
    </span>
  ) : null;
}
export function CareDetails({
  conversation: c,
  messages,
  details,
}: {
  conversation: ConversationDto;
  messages: MessageDto[];
  details: () => void;
}) {
  const [open, set] = useState(false);
  const { members, info } = useContext(CareContext);
  const owner = members[c.assigneeId ?? ""];
  const p = attendant(c, owner, info);
  const history: { person: Person; time: string; id?: string }[] = [];
  if (open)
    for (const m of messages) {
      if (
        m.conversationId !== c.id ||
        m.status === "failed" ||
        m.status === "pending"
      )
        continue;
      const person = author(m, members, info);
      if (!person) continue;
      const last = history.at(-1);
      const id = m.agentTrace?.agentId ?? m.operatorId;
      if (
        id &&
        id === last?.id &&
        last?.person.name === person.name &&
        last.person.kind === person.kind
      )
        last.time = m.createdAt;
      else history.push({ person, time: m.createdAt, id });
    }
  return (
    <>
      <button
        className="flex shrink-0 items-center rounded-lg p-1 text-left hover:bg-brand-tint focus-visible:outline-2 focus-visible:outline-brand"
        aria-label={"Atendimento · " + p.name + " · " + p.kind}
        onClick={() => set(true)}
      >
        <Badge person={p} compact />
      </button>
      {open && (
        <CrmDialog
          title="Atendimento da conversa"
          icon={Users}
          onClose={() => set(false)}
          footer={
            <Button
              onClick={() => {
                set(false);
                details();
              }}
            >
              Gerenciar atendimento
            </Button>
          }
        >
          <div className="grid gap-4 text-sm">
            <div className="grid gap-2 rounded-xl bg-subtle p-3">
              <Badge person={p} />
              {p.role && <p>{p.role}</p>}
              {!!p.teams?.length && (
                <p>Equipes do agente · {p.teams.join(", ")}</p>
              )}
              {p.at && (
                <p>Última atuação · {new Date(p.at).toLocaleString("pt-BR")}</p>
              )}
              <p>
                Responsável pela conversa · {owner?.name ?? "Sem responsável"}
              </p>
            </div>
            {!!info.transfers?.[c.id]?.length && (
              <div className="grid gap-2">
                <h3 className="font-semibold">Transferências entre agentes</h3>
                {info.transfers[c.id]!.map((t, i) => (
                  <p key={i} className="break-words text-xs">
                    {t.from} → {t.to} · {new Date(t.at).toLocaleString("pt-BR")}
                  </p>
                ))}
              </div>
            )}
            <h3 className="font-semibold">Histórico de respostas</h3>
            {history.length === 0 && <p>Nenhuma resposta identificada.</p>}
            {history
              .reverse()
              .slice(0, 20)
              .map(({ person, time }, i) => (
                <div
                  key={i}
                  className="flex flex-wrap items-center justify-between gap-1 border-b pb-2"
                >
                  <Badge person={person} />
                  <time className="text-xs text-text-3">
                    {new Date(time).toLocaleString("pt-BR")}
                  </time>
                </div>
              ))}
            <p className="text-xs text-text-3">
              Última resposta de cada sequência com autoria registrada. A troca
              de autor também pode ocorrer sem uma transferência formal.
            </p>
          </div>
        </CrmDialog>
      )}
    </>
  );
}
