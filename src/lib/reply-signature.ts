export const models = [
  "off",
  "name",
  "first",
  "team",
  "business",
  "formal",
] as const;
type Builtin = (typeof models)[number];
export type Model = Builtin | `custom:${string}`;
export type Template = {
  id: string;
  title: string;
  body: string;
  personal: boolean;
};
export function modelLabel(model: Model, templates: Template[] = []) {
  return (
    labels[model as Builtin] ??
    templates.find((t) => "custom:" + t.id === model)?.title ??
    "Personalizada"
  );
}
export type Preference = Model | "inherit";
export const labels: Record<Builtin, string> = {
  off: "Sem assinatura",
  name: "Nome completo",
  first: "Primeiro nome",
  team: "Atendimento",
  business: "Nome e empresa",
  formal: "Formal",
};
export type SignatureInfo = {
  name: string;
  company: string;
  standard: Model;
  choice: Preference;
  templates?: Template[];
};
export function signatureText(
  model: Model,
  name: string,
  company: string,
  templates: Template[] = [],
) {
  const full = name.replace(/\s+/gu, " ").trim();
  if (!full || model === "off") return "";
  if (model.startsWith("custom:")) {
    const values: Record<string, string> = {
      nome: full,
      primeiro_nome: full.split(" ")[0]!,
      empresa: company.replace(/\s+/gu, " ").trim(),
    };
    return (
      templates
        .find((t) => "custom:" + t.id === model)
        ?.body.replace(
          /{{(nome|primeiro_nome|empresa)}}/g,
          (_, key: string) => values[key]!,
        )
        .trim() ?? ""
    );
  }
  switch (model) {
    case "name":
      return "— " + full;
    case "first":
      return "— " + full.split(" ")[0];
    case "team":
      return full + " · Atendimento";
    case "business":
      return full + " | " + company.replace(/\s+/gu, " ").trim();
    case "formal":
      return "Atenciosamente,\n" + full;
  }
  return "";
}
export function effectiveModel(info: SignatureInfo) {
  return info.choice === "inherit" ? info.standard : info.choice;
}
