"use client";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { useState } from "react";
import { ActionForm } from "@/components/automation/action-form";
import { personalize } from "@/lib/wa-campaign";
import type { Settings } from "@/server/birthdays/service";
import { saveBirthdays } from "./actions";

const input = "w-full rounded-xl border bg-background p-2 text-sm";

export function BirthdayForm({ initial, company, members, units, senders, templates }: {
  initial:Settings; company:string; members:{id:string;name:string}[]; units:{id:string;name:string}[];
  senders:{id:string;name:string}[]; templates:{id:string;name:string;body:string}[];
}) {
  const [sender,setSender] = useState(initial.sender);
  const [model,setModel] = useState(initial.template);
  const [body,setBody] = useState(initial.body);
  const [variables,setVariables] = useState(initial.variables.join("\n"));
  const marketing = templates.find(row=>row.id===model);
  const content = sender==="meta" ? (marketing?.body??"").replace(/\{\{(\d+)\}\}/g,(placeholder,index:string)=>variables.split("\n")[Number(index)-1]??placeholder) : body;
  const preview = personalize(content.replaceAll("{{empresa}}",()=>company),"Marina");
  return <ActionForm action={saveBirthdays} label="Salvar automação">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">Como acompanhar<select className={input} name="mode" defaultValue={initial.mode}>
        <option value="off">Desativado</option><option value="dashboard">Mostrar no Meu dia</option>
        <option value="task">Mostrar no Meu dia e criar tarefa</option><option value="send">Mostrar no Meu dia e enviar WhatsApp</option>
      </select></label>
      <label className="grid gap-1 text-sm">Horário da automação<input className={input} name="time" type="time" defaultValue={initial.time} required /></label>
      <label className="grid gap-1 text-sm">Público<select className={input} name="audience" defaultValue={initial.audience}>
        <option value="all">Todos os contatos</option><option value="students">Alunos com matrícula ativa</option><option value="unit">Alunos de uma unidade</option>
      </select></label>
      <label className="grid gap-1 text-sm">Unidade para segmentação<select className={input} name="unit" defaultValue={initial.unit}>
        <option value="">Selecione</option>{units.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Responsável pelas tarefas<select className={input} name="assignee" defaultValue={initial.assignee}>
        <option value="">Selecione</option>{members.map(member=><option key={member.id} value={member.id}>{member.name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Conexão para enviar<select className={input} name="sender" value={sender} onChange={e=>setSender(e.target.value)}>
        <option value="">Selecione</option>{senders.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
    </div>
    {sender==="meta" ? <>
      <label className="grid gap-1 text-sm">Modelo de marketing aprovado<select className={input} name="template" value={model} onChange={e=>setModel(e.target.value)}>
        <option value="">Selecione</option>{templates.map(option=><option key={option.id} value={option.id}>{option.name}</option>)}
      </select></label>
      <label className="grid gap-1 text-sm">Variáveis do modelo, uma por linha<textarea rows={3} className={input} name="variables" value={variables} onChange={e=>setVariables(e.target.value)} /></label>
      <input type="hidden" name="body" value={body} />
    </> : <>
      <input type="hidden" name="template" value={model} />
      <input type="hidden" name="variables" value={variables} />
      <WhatsAppTextarea label="Mensagem de aniversário" rows={4} className={input} name="body" value={body} maxLength={850} onValueChange={setBody} />
    </>}
    <p className="text-sm text-text-2">Personalize com <code>{"{{primeiro_nome}}"}</code>, <code>{"{{nome}}"}</code> e <code>{"{{empresa}}"}</code>.</p>
    {!!preview && <div className="space-y-1 rounded-xl border bg-muted p-3 text-sm"><strong>Prévia da mensagem</strong><p className="whitespace-pre-wrap break-words">{preview}</p></div>}
  </ActionForm>;
}
