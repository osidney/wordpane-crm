"use client";

import { useEffect, useMemo, useState } from "react";
import { mentionNumber, participantName, type GroupParticipant } from "@/lib/whatsapp-group-mentions";
import type { MessageDto } from "@/lib/types";

type Directory = {
  people: GroupParticipant[];
  observed: { id: string; name: string }[];
  available: boolean;
};

export function useGroupParticipants(conversationId: string | undefined, messages: MessageDto[]) {
  const [result, setResult] = useState<{ id: string; data: Directory }>();
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!conversationId) return;
    const controller = new AbortController();
    void fetch("/api/conversations/" + encodeURIComponent(conversationId) + "/group-participants", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json() as Promise<Directory>;
      })
      .then(data => { if (!controller.signal.aborted) setResult({ id: conversationId, data }); })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ id: conversationId, data: { people: [], observed: [], available: false } });
      });
    return () => controller.abort();
  }, [conversationId, reload]);
  const directory = result?.id === conversationId ? result?.data : undefined;
  const names = useMemo(() => {
    if (!conversationId) return undefined;
    const names = new Map<string, string>();
    for (const person of directory?.observed ?? []) names.set(mentionNumber(person.id), person.name);
    for (const message of messages) {
      const name = participantName(message.groupSenderName);
      if (!name || message.conversationId !== conversationId) continue;
      for (const id of message.groupSenderIds ?? []) names.set(mentionNumber(id), name);
    }
    for (const person of directory?.people ?? []) {
      const name = person.name ?? person.aliases.map(id => names.get(mentionNumber(id))).find(Boolean);
      if (name) for (const id of person.aliases) names.set(mentionNumber(id), name);
    }
    return names;
  }, [conversationId, directory, messages]);
  return {
    names,
    people: directory?.people,
    available: directory?.available,
    refresh: () => { setResult(undefined); setReload(value => value + 1); },
  };
}

export function filterGroupParticipants(people: GroupParticipant[], query: string) {
  const normalize = (name: string) => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("pt-BR");
  const term = normalize(query.trim());
  return people.filter(person => normalize(person.name ?? "").includes(term)
    || (term.length > 0 && person.aliases.some(id => mentionNumber(id).endsWith(term))))
    .sort((first, second) => (first.name ?? "Participante").localeCompare(second.name ?? "Participante", "pt-BR"))
    .slice(0, 8);
}
