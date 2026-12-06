"use client";

import { ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formFields, profileFormFields, suggestFormMapping, type FormMapping } from "@/lib/form-mapping";

const basics = ["name", "email", "phone", "service", "message", "page", "submission"] as const;
const destinations = [...basics, ...profileFormFields];
type Standard = keyof typeof formFields;

export function FormMappingEditor({ value, onChange }: {
  value: FormMapping;
  onChange: (mapping: FormMapping) => void;
}) {
  const [sample, setSample] = useState("");
  const [message, setMessage] = useState("");
  const custom = value.custom ?? [];

  function suggest(source: string) {
    try {
      const data: unknown = JSON.parse(source);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error();
      const suggested = suggestFormMapping(data, value);
      onChange(suggested);
      setMessage(Object.keys(suggested).length > 1
        ? "Revise os campos sugeridos antes de salvar."
        : "O exemplo não contém campos que possam ser mapeados.");
      setSample("");
    } catch {
      setMessage("Cole um exemplo válido em JSON, como o conteúdo que o formulário envia.");
    }
  }

  function editCustom(index: number, key: "label" | "path", text: string) {
    onChange({ ...value, custom: custom.map((field, i) => i === index ? { ...field, [key]: text } : field) });
  }

  function standardField(field: Standard) {
    return <label className="grid gap-1 text-sm" key={field}>
      <span>{formFields[field]}</span>
      <Input
        value={value[field] ?? ""}
        onChange={event => onChange({ ...value, [field]: event.target.value })}
        maxLength={150}
        placeholder="Reconhecimento automático"
      />
    </label>;
  }

  return <div className="space-y-4">
    <section className="space-y-2 rounded-xl border bg-subtle p-4">
      <label className="block text-sm font-semibold">
        Colar exemplo do formulário
        <textarea
          className="mt-2 block w-full resize-y rounded-xl border bg-background p-3 font-mono text-xs"
          value={sample}
          rows={3}
          maxLength={65536}
          placeholder={'{ "nome": "Ana", "email": "ana@example.com", "prazo": "30 dias" }'}
          onChange={event => setSample(event.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" type="button" variant="outline" disabled={!sample.trim()} onClick={() => suggest(sample)}>
          <ClipboardPaste size={15} aria-hidden /> Sugerir campos
        </Button>
        <Button size="sm" type="button" variant="ghost" onClick={() => suggest(JSON.stringify({
          nome: "Ana Silva", email: "ana@example.com", whatsapp: "5511999990000",
          servico: "Criação de site", prazo_desejado: "30 dias", faixa_de_orcamento: "R$ 3.000 a R$ 5.000",
        }))}>Usar exemplo</Button>
      </div>
      {message && <p role="status" className="text-xs text-text-2">{message}</p>}
    </section>

    <details className="rounded-xl border p-4" open={Object.keys(value).some(key => key !== "custom") || undefined}>
      <summary className="cursor-pointer text-sm font-semibold">Campos do cadastro</summary>
      <p className="my-2 text-xs text-text-2">Informe o nome recebido ou o caminho no JSON, como cliente.nome.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {destinations.map(standardField)}
      </div>
      <details className="mt-3 border-t pt-3">
        <summary className="cursor-pointer text-sm font-medium">Dados de campanha</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {(Object.keys(formFields) as Standard[]).filter(field => !destinations.some(item => item === field)).map(standardField)}
        </div>
      </details>
    </details>

    <section className="space-y-3 rounded-xl border p-4">
      <div>
        <h3 className="text-sm font-semibold">Campos extras na ficha do contato</h3>
        <p className="text-xs text-text-2">Os campos aparecem em Informações do atendimento quando o formulário traz uma resposta.</p>
      </div>
      {custom.map((field, index) => <div key={index} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <label className="grid gap-1 text-sm">Nome na ficha
          <Input maxLength={60} value={field.label} onChange={event => editCustom(index, "label", event.target.value)} placeholder="Ex.: Prazo desejado" />
        </label>
        <label className="grid gap-1 text-sm">Campo no formulário
          <Input maxLength={150} value={field.path} onChange={event => editCustom(index, "path", event.target.value)} placeholder="Ex.: projeto.prazo" />
        </label>
        <Button size="icon" type="button" variant="outline" aria-label={"Remover campo " + (field.label || (index + 1))} onClick={() => {
          onChange({ ...value, custom: custom.filter((_, i) => i !== index) });
        }}><Trash2 size={15} aria-hidden /></Button>
      </div>)}
      <Button type="button" size="sm" variant="outline" disabled={custom.length >= 20} onClick={() => {
        onChange({ ...value, custom: [...custom, { label: "", path: "" }] });
      }}><Plus size={15} aria-hidden /> Adicionar campo</Button>
    </section>
  </div>;
}
