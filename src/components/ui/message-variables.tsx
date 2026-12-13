"use client";
import { useRef, useState, type RefObject } from "react";
import { Braces } from "lucide-react";

export type MessageOptions = readonly (readonly [string,string,string,string])[];
export function MessageVariables({options,editor,change,label}:{
  options:MessageOptions;
  editor:RefObject<HTMLInputElement|HTMLTextAreaElement|null>;
  change:(value:string)=>void;
  label:string;
}){
  const [error,setError]=useState("");
  function insert(key:string){
    const input=editor.current;
    if(!key || !input || input.disabled || input.readOnly) return;
    // Official templates initially contain a first-name placeholder in each parameter.
    const replaceDefault=input instanceof HTMLInputElement && input.value==="{{primeiro_nome}}" && input.selectionStart===input.selectionEnd;
    const start=replaceDefault ? 0 : input.selectionStart ?? input.value.length;
    const end=replaceDefault ? input.value.length : input.selectionEnd ?? start;
    const code="{{"+key+"}}";
    const next=input.value.slice(0,start)+code+input.value.slice(end);
    if(input.maxLength>=0 && next.length>input.maxLength){
      setError("A variável excede o limite de caracteres.");
      return;
    }
    setError("");
    change(next);
    requestAnimationFrame(()=>{
      if(input!==editor.current) return;
      input.focus();
      input.setSelectionRange(start+code.length,start+code.length);
    });
  }
  return <div className="min-w-0">
    <div className="relative inline-flex max-w-full items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-sm font-semibold text-primary focus-within:ring-2 focus-within:ring-ring">
      <Braces size={15} aria-hidden/> Inserir variável
      <select aria-label={"Inserir variável em "+label} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        value="" onChange={e=>insert(e.target.value)}>
        <option value="" disabled>Inserir variável</option>
        {Array.from(new Set(options.map(([group])=>group))).map(group=>
          <optgroup key={group} label={group}>
            {options.filter(([g])=>g===group).map(([,key,title,sample])=>
              <option key={key} value={key}>{title} · {sample}</option>)}
          </optgroup>)}
      </select>
    </div>
    {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
  </div>;
}

export function VariableInput({options,label,value,change,maxLength=250}:{
  options:MessageOptions;label:string;value:string;change:(next:string)=>void;maxLength?:number;
}){
  const editor=useRef<HTMLInputElement>(null);
  return <div className="flex flex-wrap items-end gap-2">
    <label className="min-w-0 flex-auto">{label}
      <input ref={editor} maxLength={maxLength} value={value} onChange={e=>change(e.target.value)}/>
    </label>
    <MessageVariables options={options} label={label} editor={editor} change={change}/>
  </div>;
}
