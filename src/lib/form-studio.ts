import { z } from "zod";
import { formMappingSchema } from "./form-mapping";

export const labels = {
  name: "Nome",
  email: "E-mail",
  phone: "WhatsApp",
  company: "Empresa",
  cpfCnpj: "CPF ou CNPJ",
  select: "Seleção",
  message: "Mensagem",
  date: "Data",
  radio: "Escolha única",
  text: "Texto curto",
  accept: "Aceite",
  hidden: "Oculto",
};
export type Kind = keyof typeof labels;
export const targets = {
  name: "Nome",
  phone: "WhatsApp",
  email: "E-mail",
  service: "Serviço de interesse",
  message: "Mensagem",
  cpfCnpj: "CPF ou CNPJ",
  city: "Cidade",
  custom: "Campo adicional",
};
const field = z.object({
  id: z.uuid(),
  kind: z.enum(Object.keys(labels) as [Kind, ...Kind[]]),
  label: z.string().trim().min(1).max(60),
  hint: z.string().max(250),
  required: z.boolean(),
  target: z.enum(
    Object.keys(targets) as [keyof typeof targets, ...(keyof typeof targets)[]],
  ),
  choices: z.string().max(1200),
});
export const studio = z.object({
  paused: z.boolean().optional(),
  title: z.string().trim().min(1).max(100),
  intro: z.string().max(350),
  button: z.string().trim().min(1).max(60),
  success: z.string().trim().min(1).max(350),
  color: z.string().regex(/^#[a-f0-9]{6}$/i),
  fields: z.array(field).max(25),
  owner: z.string().max(150),
  stage: z.string().max(150),
  minutes: z.number().int().min(1).max(10080),
  rotate: z.boolean(),
  whatsapp: z.string().regex(/^(?:[1-9]\d{9,14})?$/),
  greeting: z.string().max(400),
  schedule: z.boolean(),
});
export type Design = z.infer<typeof studio>;
export type Field = Design["fields"][number];
export type RecordForm = {
  id: string;
  draft: Design;
  live: boolean;
  views: number;
  total: number;
  revision: number;
};
export const choices = (x: Field) =>
  x.choices
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
export function mapping(d: Design) {
  return formMappingSchema.safeParse({
    ...Object.fromEntries(
      d.fields
        .filter((x) => x.target !== "custom")
        .map((x) => [x.target, x.id]),
    ),
    custom: d.fields
      .filter((x) => x.target === "custom")
      .map((x) => ({ label: x.label, path: x.id })),
  });
}
export function problem(d: Design) {
  const required = d.fields
    .filter((x) => x.required && x.kind !== "hidden")
    .map((x) => x.target);
  if (
    !required.includes("name") ||
    !required.some((k) => k === "phone" || k === "email")
  )
    return "Inclua o nome e pelo menos um contato obrigatório (WhatsApp ou e-mail).";
  const keys = d.fields.map((x) => (x.target === "custom" ? x.id : x.target));
  if (
    new Set(keys).size !== keys.length ||
    new Set(d.fields.map((x) => x.id)).size !== keys.length
  )
    return "Vincule cada campo do CRM apenas uma vez.";
  if (
    d.fields.some(
      (x) => ["radio", "select"].includes(x.kind) && choices(x).length < 2,
    )
  )
    return "Informe pelo menos duas opções nos campos de seleção.";
  if (
    d.fields.some(
      (x) => ["hidden", "accept"].includes(x.kind) && x.target !== "custom",
    )
  )
    return "Use campo adicional para aceites e campos ocultos.";
  if (!mapping(d).success)
    return "Use nomes diferentes dos campos padrão para os campos adicionais.";
  return "";
}
export function visitor(d: Design) {
  return {
    title: d.title,
    intro: d.intro,
    button: d.button,
    color: d.color,
    fields: d.fields
      .filter((x) => x.kind !== "hidden")
      .map(({ id, label, kind, hint, required, choices }) => ({
        id,
        label,
        kind,
        hint,
        required,
        choices,
      })),
  };
}
export type Visitor = ReturnType<typeof visitor>;
