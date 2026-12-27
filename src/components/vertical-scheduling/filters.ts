import { businessSchedule } from "@/lib/business-agenda";
import { z } from "zod";
import { addDaysISO, zonedWallClockToUtc } from "@/lib/time/slots";
import type { PackageRow } from "@/server/vertical-scheduling/service";

export type ScheduleQuery = {
  retornos?: string; ativos?: string; guia?: string; busca?: string; atendimento?: string; contato?: string; dia?: string; situacao?: string;
  profissional?: string; servico?: string; pacote?: string; equipe?: string;
};

export const safeText = (value:unknown, length=100) => z.string().trim().catch("").parse(value).slice(0,length);
export const safeId = (value:unknown) => z.uuid().safeParse(value).data;
export const safeDay = (value:unknown) => z.iso.date().min(10).refine(day=>day>="1000-01-01" && day<"9999-12-31").safeParse(value).data;
export const shortDate = (value:string) => value.split("-").reverse().join("/");
export const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
export const shifts = (days: number[]) => weekdays.filter((_,i)=>days.includes(i+1)).join(", ");

export function dayBounds(day:string | undefined, timezone:string) {
  if (!day) return {};
  return {
    from:zonedWallClockToUtc(day,"00:00",timezone)?.toISOString(),
    to:zonedWallClockToUtc(addDaysISO(day,1),"00:00",timezone)?.toISOString(),
  };
}

export function agendaLink(type:"clinic"|"barber"|"meet", day:string, id:string) {
  return businessSchedule(type==="meet"?"aesthetics":type,day) + "#" + type + "-" + encodeURIComponent(id);
}

export function packageBalance(pack: PackageRow, day:string) {
  const balance = Math.max(0,pack.total-pack.used-pack.reserved);
  if (pack.status==="cancelled") return { label:"Cancelado", available:0 };
  if (pack.expires && pack.expires<day) return { label:"Vencido", available:0 };
  if (!balance) return { label:pack.reserved ? "Saldo reservado" : "Concluído", available:0 };
  return { label:"Ativo", available:balance };
}
