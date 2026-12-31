import { labelInTz } from "@/lib/time/slots";
import { interactiveSchema, type UazInteractive } from "@/lib/uazapi-interactive";
import type { MeetingEmail } from "./meeting-email";

type Buttons = Extract<UazInteractive, { type: "buttons" }>;
type Action = { text: string; id: string | undefined | null };
function interactive(text: string, actions: Action[]): Buttons | undefined {
  const buttons = actions
    .filter((item) => !!item.id)
    .slice(0, 3)
    .map((item) => ({ ...item, type: "URL" }));
  const parsed = interactiveSchema.safeParse({ type: "buttons", text, buttons });
  return parsed.success && parsed.data.type === "buttons" ? parsed.data : undefined;
}

export function bookingLinkButtons(reply: string, url: string) {
  if (!reply.endsWith(url)) return;
  const message = reply.slice(0, -url.length).trim().replace(/[:.]$/, ".");
  return interactive(message, [{ text: "Ver horários", id: url }]);
}

export function maskedInviteAddress(email: string) {
  const [local, domain] = email.split("@");
  return local!.slice(0, 1) + "***@" + domain;
}

export function meetingMessage(
  input: Omit<MeetingEmail, "to">,
  options: {
    buttons: boolean;
    reminderMinutes: number;
    acceptedEmail?: string;
    askEmail?: boolean;
    pending?: boolean;
  },
) {
  const cancelled = input.kind === "cancelled";
  const reminder = input.kind === "reminder";
  const zone = input.timezone === "America/Sao_Paulo" ? "horário de Brasília" : input.timezone;
  const info = [
    input.title !== "Reunião" && input.title,
    labelInTz(input.start.toISOString(), input.timezone) + " (" + zone + ") · " + input.minutes + " min",
    "Com: " + input.host,
  ]
    .filter(Boolean)
    .join("\n");
  const headline = {
    confirmed: "Reunião confirmada",
    cancelled: "Reunião cancelada",
    rescheduled: "Reunião reagendada",
    reminder: "Lembrete de reunião",
  }[input.kind];
  const body = [
    headline,
    info,
    options.pending && !cancelled && "O link da reunião ainda está pendente.",
    !cancelled && input.description,
    options.acceptedEmail &&
      (cancelled ? "Também enviamos o cancelamento para " : "Também enviamos os detalhes para ") +
        options.acceptedEmail +
        ".",
    options.askEmail &&
      "Quer receber o convite por e-mail também? Se quiser, responda apenas com seu e-mail para salvar no cadastro e receber o convite.",
  ]
    .filter(Boolean)
    .join("\n");
  const join = { text: "Entrar na reunião", id: input.meetingLink };
  const confirm = { text: "Confirmar presença", id: input.confirmUrl };
  const change = { text: "Reagendar", id: input.rescheduleUrl };
  const cancel = { text: "Cancelar reunião", id: input.cancelUrl };
  const actions = cancelled
    ? []
    : !reminder
      ? [join, change, cancel, confirm]
      : options.reminderMinutes >= 1440
        ? [confirm, change, cancel, join]
        : options.reminderMinutes <= 15 && join.id
          ? [join]
          : [join, confirm, cancel, change];
  const valid = actions.filter((item) => !!item.id);
  const text = [body, ...valid.map((action) => action.text + ": " + action.id)].join("\n");
  return { text, buttons: options.buttons ? interactive(body, valid) : undefined };
}
