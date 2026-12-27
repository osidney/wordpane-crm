"use client";
import { useSnoozes } from "@/components/ui/snoozes";
import {waitKey} from "@/lib/activity";
import { Bell } from "lucide-react";
import { Section } from "./section";
import { returnDay, dismissReminder,isArrival,reminderTime,isMentionReminder,reminderHref,useActionReminders } from "@/components/pipeline/action-reminders";
import { useEsperas } from "@/components/esperando/estado";
import { textoMinutos, UMBRAL_AVISO_MIN } from "@/lib/esperando";
import { urlDeConversacion } from "@/lib/avisos-sistema";

export function DayNotifications({ timezone }: { timezone: string }) {
  const reminders = useActionReminders();
  const {until}=useSnoozes();
  const waits = (useEsperas() ?? []).filter(wait=>!until[waitKey(wait)]);
  const fmt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone });
  return <Section limit={3} title="Notificações" icon={Bell} rows={[
    ...reminders.map(item => ({
      id: "action-" + item.id, title: item.action, detail: item.contact + " · " + reminderTime(item) + " " + (returnDay(item) ?? fmt.format(new Date(item.due))),
      href: reminderHref(item),
      onOpen: isMentionReminder(item) || isArrival(item) ? () => void dismissReminder(item) : undefined,
    })),
    ...waits.filter(wait => wait.minutos >= UMBRAL_AVISO_MIN).map(wait => ({
      id: "wait-" + wait.id, title: wait.nombre, detail: "Aguardando resposta há " + textoMinutos(wait.minutos),
      href: urlDeConversacion(wait.id) + "&vista=esperando",
    })),
  ]} />;
}
