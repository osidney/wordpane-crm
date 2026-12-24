import { z } from "zod";

export const formFields = {
  name: "Nome", email: "E-mail", phone: "Telefone",
  service: "Serviço de interesse", page: "Página de origem", message: "Mensagem",
  submission: "ID do envio", website: "Site", cpfCnpj: "CPF ou CNPJ",
  postalCode: "CEP", address: "Endereço", addressNumber: "Número",
  complement: "Complemento", province: "Bairro", city: "Cidade", state: "Estado", country: "País",
  gclid: "GCLID", gbraid: "GBRAID", wbraid: "WBRAID", fbclid: "FBCLID", fbc: "FBC",
  ttclid:"TikTok Click ID",msclkid:"Microsoft Click ID",li_fat_id:"LinkedIn Click ID",twclid:"X Click ID",epik:"Pinterest Click ID",oppref:"Referência do anúncio",
  ad_group_id: "ID do conjunto de anúncios", audience_name: "Público do anúncio",
  utm_source: "UTM origem", utm_medium: "UTM mídia", utm_campaign: "UTM campanha",
  utm_content: "UTM conteúdo", utm_term: "UTM termo",
} as const;

export const profileFormFields = [
  "website", "cpfCnpj", "postalCode", "address", "addressNumber",
  "complement", "province", "city", "state", "country",
] as const;

const path = z.string().trim().max(150);
const customField = z.object({
  label: z.string().trim().min(1).max(60),
  path: path.min(1),
});
export const formKey = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const reserved = new Set([
  ...Object.keys(formFields), ...Object.values(formFields), "Formulário", "Campanha",
  "Telefone", "WhatsApp", "Email", "CPF", "CNPJ", "__proto__", "constructor", "prototype",
].map(formKey));

export const formMappingSchema = z.object({
  ...Object.fromEntries(Object.keys(formFields).map(key => [key, path.optional()])),
  custom: z.array(customField).max(20).optional(),
}).superRefine(({ custom }, ctx) => {
  const seen = new Set(reserved);
  custom?.forEach(({ label }, index) => {
    const key = formKey(label);
    if (!key || seen.has(key)) {
      ctx.addIssue({
        code: "custom",
        path: ["custom", index, "label"],
        message: "Use um nome próprio, diferente dos campos do cadastro e dos demais campos.",
      });
    }
    seen.add(key);
  });
});

export type FormMapping = Partial<Record<keyof typeof formFields, string>> & {
  custom?: z.infer<typeof customField>[];
};

export function fieldText(value: unknown): string | undefined {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "Sim" : "Não";
  if (!Array.isArray(value) || !value.every(item => typeof item === "string" || typeof item === "number"))
    return undefined;
  return value.map(String).map(item => item.trim()).filter(Boolean).join(", ");
}

export function suggestFormMapping(payload: unknown, current: FormMapping): FormMapping {
  const available: { path: string; label: string }[] = [];
  const mapping: FormMapping = { ...current, custom: [...(current.custom ?? [])] };
  function walk(value: unknown, source: string, depth: number) {
    if (available.length >= 120 || depth > 12) return;
    const leaf = source.split(".").at(-1) ?? "";
    if (fieldText(value) !== undefined) {
      if (source && source.length <= 150) available.push({ path: source, label: leaf });
      return;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const record = value as Record<string, unknown>;
    if (source && Object.hasOwn(record, "value") && fieldText(record.value) !== undefined) {
      if (source.length <= 150) available.push({
        path: source, label: typeof record.title === "string" && record.title.trim() ? record.title : leaf,
      });
      return;
    }
    for (const [key, entry] of Object.entries(record)) {
      if (["__proto__", "constructor", "prototype"].includes(key)) continue;
      walk(entry, source ? source + "." + key : key, depth + 1);
    }
  }
  walk(payload, "", 0);

  const aliases: Record<string, keyof typeof formFields> = {
    nomecompleto: "name", fullname: "name", nomedocliente: "name",
    celular: "phone", whatsapp: "phone", tel: "phone",
    interesse: "service", servico: "service",
    pagina: "page", pageurl: "page", sourceurl: "page",
    comentario: "message", submissionid: "submission", eventid: "submission",
    cpf: "cpfCnpj", cnpj: "cpfCnpj",
  };
  for (const [field, label] of Object.entries(formFields)) {
    for (const key of [formKey(field), formKey(label)])
      aliases[key] = field as keyof typeof formFields;
  }
  const seen = new Set([...reserved, ...(current.custom ?? []).map(field => formKey(field.label))]);
  for (const { path, label } of available) {
    const key = formKey(label);
    const field = Object.hasOwn(aliases, key) ? aliases[key] : undefined;
    if (field) {
      mapping[field] ||= path;
      continue;
    }
    if (mapping.custom!.length === 20 || seen.has(key) || !key ||
        Object.values(mapping).includes(path) || mapping.custom!.some(field => field.path === path) ||
        /^(meta\.|_|headers\.)/i.test(path) || /(?:token|password|secret|senha|signature|nonce|ipaddress)/i.test(key))
      continue;
    const cleaned = label.replace(/[_-]+/g, " ").trim().slice(0, 60);
    if (!cleaned) continue;
    seen.add(key);
    mapping.custom!.push({ path, label: cleaned.charAt(0).toUpperCase() + cleaned.slice(1) });
  }
  return mapping;
}
