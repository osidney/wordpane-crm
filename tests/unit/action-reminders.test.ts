import {expect,it} from "vitest";
import {orderedReminders, reminderHref} from "@/components/pipeline/action-reminders";

const task = {kind:"task" as const,id:"t", action:"Ligar", contact:"Tarefa", due:"2026-12-14T21:00:00Z", version:1};
const lead = {...task,kind:"entry" as const,href:"/pipeline?oferta=x",due:"2026-12-14T18:32:00Z"};
const review = {...task,kind:"review" as const,href:"/formularios?revisao=x",due:"2026-12-14T18:29:00Z"};
it("coloca entradas recentes na frente sem alterar a fila de Meu dia",()=>{
 const mention = {...task,kind:"mention" as const};
 const later = {...task,due:"2026-12-14T22:00:00Z"};
 const items=[later,task,review,mention,lead];
 expect(orderedReminders(items)).toEqual([lead,review,mention,task,later]);
 expect(items[0]).toBe(later);
});
it("preserva o destino individual de cada aviso",()=>{
 expect([lead,review,task,{...task,kind:undefined}].map(reminderHref)).toEqual([lead.href,review.href,"/tarefas/t","/pipeline?oferta=t"]);
});
it("prioriza o risco alto e abre a conversa correspondente",()=>{
 const incident={...task,kind:"incident" as const,href:"/inbox?conversation=x"};
 expect(orderedReminders([lead,task,incident])).toEqual([incident,lead,task]);
 expect(reminderHref(incident)).toBe(incident.href);
});
