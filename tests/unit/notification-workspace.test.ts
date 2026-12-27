import { describe, expect, it } from "vitest";
import type { Reminder } from "@/components/pipeline/action-reminders";
import { localBrief, noticeKey, recordKey, remainingSnoozes, waitKey, wakeTime } from "@/lib/activity";
import { alertsSchema, defaultAlerts } from "@/lib/settings-center";
const reminder:Reminder={id:"a",version:1,due:"2026-12-27",action:"Retornar",contact:"Marina",kind:"task"};

describe("Central de notificações",()=>{
  it("reúne menção e prazo da mesma tarefa sem misturar nomes iguais",()=>{
    expect(recordKey(reminder)).toBe(recordKey({...reminder,kind:"mention",id:"comment",taskId:"a"}));
    expect(recordKey(reminder)).not.toBe(recordKey({...reminder,id:"b"}));
  });
  it("reúne supervisão e follow-up pela conversa, preservando outras filas",()=>{
    const follow={...reminder,kind:"followup" as const,conversationId:"abc 1"};
    expect(recordKey(follow)).toBe(recordKey({...reminder,kind:"incident",href:"/inbox?conversation=abc%201"}));
    expect(recordKey(follow)).not.toBe(recordKey({...follow,conversationId:"abc 2"}));
  });
  it("novos prazos e esperas do mesmo registro voltam a alertar",()=>{
    expect(noticeKey(reminder)).not.toBe(noticeKey({...reminder,version:2}));
    expect(noticeKey(reminder)).not.toBe(noticeKey({...reminder,taskReminder:10}));
    const follow={...reminder,kind:"proposal" as const,version:2};
    expect(noticeKey(follow)).not.toBe(noticeKey({...follow,due:"2026-12-28"}));
    const w={id:"1",desde:"2026-12-27T10:00Z",nombre:"Maria",minutos:18};
    expect(waitKey(w)).not.toBe(waitKey({...w,desde:"2026-12-27T11:00Z"}));
  });
  it("descarta horários expirados e valores inválidos",()=>{
    expect(remainingSnoozes({"task:1":200,"task:2":100,"task:3":"300",bad:200},100)).toEqual({"task:1":200});
    expect(remainingSnoozes(null,100)).toEqual({});
  });
  it("calcula lembretes para amanhã inclusive na virada do ano",()=>{
    const now=new Date(2026,11,31,23,55);
    expect(wakeTime(0,now)).toBe(new Date(2027,0,1,9).getTime());
    expect(wakeTime(15,now)).toBe(now.getTime()+900000);
  });
  it("preserva preferências anteriores de alertas",()=>{
    const events={...defaultAlerts.events,proposal:undefined} as Record<string,unknown>;
    delete events.proposal;
    expect(alertsSchema.parse({...defaultAlerts,events}).events.proposal).toEqual({visible:true,sound:false,desktop:false});
  });
  it("o resumo local não soma prazos vencidos duas vezes",()=>{
    const brief=localBrief({atendimentos:2,foraDoPrazo:2,alertas:0,mencoes:0,retornos:1,outros:0});
    expect(brief).toContain("prazo vencido (2)");
    expect(brief).not.toContain("fila de espera");
    expect(brief).toContain("follow-ups (1)");
  });
});
