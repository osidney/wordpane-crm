import Link from "next/link";
import { shortDate } from "./filters";
import { textLink } from "./fields";

export function ReturnFilter({ active, href }: { active: boolean; href: string }) {
  return <div id="retornos" className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
    <h3 className="font-semibold">{active ? "Retornos até hoje" : "Retornos previstos"}</h3>
    <Link className={textLink} href={href+"#retornos"}>
      {active ? "Mostrar todos" : "Ver pendentes até hoje"}
    </Link>
    {active && <p className="basis-full text-xs text-text-2">Retornos previstos até hoje, sem novo atendimento marcado.</p>}
  </div>;
}

export function ReturnStatus({ due, pending, today }: { due:string; pending:boolean; today:string }) {
  const tone = pending || due===today ? "bg-brand-tint text-brand-text" :
    due<today ? "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200" : "bg-subtle text-text-2";
  return <span className={"inline-flex rounded-lg px-2 py-1 text-xs font-semibold "+tone}>
    {pending ? "Já agendado" : due===today ? "Retorno hoje" :
      (due<today ? "Pendente desde " : "Retorno em ") + shortDate(due)}
  </span>;
}
