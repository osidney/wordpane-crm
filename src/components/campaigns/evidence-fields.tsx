import { consentEvidence, todayInBrazil } from "@/lib/campaign-consent";

export const blankEvidence = {source:"",date:"",confirmed:false};
export const validEvidence = (value:typeof blankEvidence) => consentEvidence.safeParse(value).success;

export function EvidenceFields({value,change,csv=false}:{
  value:typeof blankEvidence; change:(v:typeof blankEvidence)=>void; csv?:boolean;
}) {
  return <div className="space-y-3 rounded-xl border border-line p-3 text-sm">
    <label className="flex items-start gap-2">
      <input className="mt-1 accent-primary" type="checkbox" checked={value.confirmed}
        onChange={e=>change({...value,confirmed:e.target.checked})}/>
      Confirmo que {csv ? "todos os contatos válidos do arquivo" : "os contatos selecionados"} já autorizaram campanhas pelo WhatsApp.
    </label>
    {(!csv || value.confirmed) && <>
      <label className="block">Origem da autorização
        <input className="mt-1 block w-full rounded-lg border bg-card p-2" placeholder="Ex. Formulário de ofertas do site"
          maxLength={120} value={value.source} onChange={e=>change({...value,source:e.target.value})}/>
      </label>
      <label className="block">Data do aceite
        <input className="mt-1 block w-full rounded-lg border bg-card p-2" type="date" max={todayInBrazil()}
          value={value.date} onChange={e=>change({...value,date:e.target.value})}/>
      </label>
      <p className="text-xs text-text-2">Agrupe apenas aceites da mesma origem e data. Descadastros serão preservados.</p>
    </>}
  </div>;
}
