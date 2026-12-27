import { labels, targets, type Design, type Field } from "@/lib/form-studio";
import type { TeamDirectory } from "@/lib/work-queue";
import type { Stage } from "./directory";

type Difference = { title: string; before: string; after: string };
const yes = (value: boolean) => value ? "Sim" : "Não";
function describe(field: Field, i: number) {
  return [
    "#" + (i + 1), field.label, labels[field.kind], targets[field.target],
    field.required ? "Obrigatório" : "Opcional",
    field.kind === "hidden" ? "Valor oculto" : field.hint, ["select","radio"].includes(field.kind) ? field.choices : "",
  ].filter(Boolean).join(" · ");
}
function signature(field: Field, index: number) {
  return JSON.stringify([index,field.label,field.kind,field.target,field.required,field.hint,field.choices]);
}
export function formChanges(a: Design, b: Design, team: TeamDirectory, stages: Stage[]): Difference[] {
  const changes: Difference[] = [];
  const add = (title: string, before: string, after: string, changed = before !== after) => {
    if (changed) changes.push({title, before: before || "—", after: after || "—"});
  };
  const owner = (id: string) => team.members.find(m => m.id === id)?.name || "Responsável indisponível";
  const stage = (id: string) => {
    const s = stages.find(item => item.id === id);
    return !id ? "Primeira etapa aberta" : s ? s.funnel + " → " + s.name : "Etapa indisponível";
  };
  add("Título", a.title, b.title);
  add("Introdução", a.intro, b.intro);
  add("Botão de envio", a.button, b.button);
  add("Mensagem de confirmação", a.success, b.success);
  add("Cor", a.color, b.color);
  add("Funil e etapa", stage(a.stage), stage(b.stage), a.stage !== b.stage);
  add("Responsável", owner(a.owner), owner(b.owner), a.owner !== b.owner);
  add("Rodízio da equipe", yes(a.rotate), yes(b.rotate));
  add("Agendar retorno", yes(a.schedule), yes(b.schedule));
  add("Prazo de retorno", a.minutes + " min", b.minutes + " min");
  add("WhatsApp", a.whatsapp, b.whatsapp);
  add("Saudação", a.greeting, b.greeting);
  for (const [i, field] of a.fields.entries()) {
    const j = b.fields.findIndex(x => x.id === field.id);
    const next = b.fields[j];
    if (!next) add("Campo removido", describe(field,i), "");
    else if (signature(field,i) !== signature(next,j)) {
      const hidden = field.kind === "hidden" && next.kind === "hidden" && field.hint !== next.hint;
      add(hidden ? "Valor oculto alterado" : "Campo alterado", describe(field,i), describe(next,j), true);
    }
  }
  for (const [i, field] of b.fields.entries()) {
    if (!a.fields.some(x => x.id === field.id)) add("Campo adicionado", "", describe(field,i));
  }
  return changes;
}
