import { z } from "zod";
export const glyphs = [
  "Conversas",
  "Indicadores",
  "Agenda",
  "Pipeline",
  "Contatos",
  "Atendimento",
  "Agente de IA",
  "Campanhas",
  "Financeiro",
  "Prospecção",
  "Propostas",
  "E-mail",
  "Tarefas",
  "Notificações",
  "Início",
  "Resultados",
  "Parcerias",
  "Automação",
  "Metas",
  "Site",
  "Segurança",
  "Prazos",
  "Celular",
  "Negócios",
] as const;
const text = z.string().trim().max(160);
const hex = z.string().regex(/^#[0-9a-f]{6}$/i);
const image = z
  .string()
  .max(550000)
  .regex(/^(?:data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+=*)?$/);
const publicLink = z.string().trim().max(500).refine((value) => {
  if (!value) return true;
  try {
    const u = new URL(value);
    return /^https:\/\//i.test(value) && !/[\s\\]/.test(value) && !value.includes("@") && !u.username && !u.password;
  } catch { return false; }
}, "Informe um endereço HTTPS válido, sem credenciais.").optional();
export const loginSchema = z
  .object({
    layout: z.enum(["Direita", "Esquerda", "Centro"]),
    background: z.enum(["Automático", "Cor sólida", "Degradê", "Imagem"]),
    first: hex,
    second: hex,
    accent: hex,
    inherit: z.boolean(),
    logo: image,
    photo: image,
    title: text.min(1),
    description: z.string().trim().max(300),
    footer: text,
    heading: z.string().trim().max(72).optional(),
    welcome: z.string().trim().max(240).optional(),
    autoFeatures:z.boolean().optional(),
    font:z.enum(["Padrão do CRM","Inter","Manrope","Urbanist","DM Sans","Archivo","Atkinson","IBM Plex Sans"]).optional(),
    panel: z.enum(["Destaques","Gráfico","Somente texto"]).optional(),
    helpUrl: publicLink,
    privacyUrl: publicLink,
    termsUrl: publicLink,
    features: z
      .array(
        z.object({
          title: text,
          description: z.string().max(240),
          icon: z.enum(glyphs),
          enabled: z.boolean(),
        }),
      )
      .max(8),
  })
  .refine(
    (x) => x.background !== "Imagem" || !!x.photo,
    "Envie uma imagem de fundo.",
  );
export type LoginTheme = z.infer<typeof loginSchema>;
export const newLogin = (accent: string): LoginTheme => ({
  layout: "Esquerda",
  panel: "Gráfico",
  background: "Automático",
  first: "#10342e",
  second: "#092824",
  accent,
  inherit: true,
  logo: "",
  photo: "",
  title: "Mais tempo para fechar bons negócios.",
  description:
    "Organize conversas, acompanhe oportunidades e planeje o próximo passo com sua equipe.",
  footer: "",
  features: [0, 1, 2].map((n) => ({
    icon: glyphs[n]!,
    title: ["Atendimento multicanal", "Funil de vendas", "Agenda e tarefas"][
      n
    ]!,
    description: "",
    enabled: true,
  })),
});
export function newPortalLogin(accent:string, plans:boolean, invoices:boolean, courses:boolean):LoginTheme {
  const features:LoginTheme["features"]=[
    {title:plans?"Serviços e contratos":"Propostas e serviços",description:plans?"Planos, prazos e assinaturas":"Propostas e serviços vinculados",icon:"Propostas",enabled:true},
    {title:"Financeiro",description:invoices?"Faturas e notas fiscais":"Faturas e pagamentos",icon:"Financeiro",enabled:true},
  ];
  if(courses)features.push({title:"Meus cursos",description:"Aulas, trilhas e certificados",icon:"Início",enabled:true});
  features.push({title:"Atendimento",description:"Solicitações e respostas da equipe",icon:"Atendimento",enabled:true});
  return {...newLogin(accent),autoFeatures:true,panel:"Destaques",layout:"Direita",title:"Tudo o que é seu, em um só lugar.",description:"",features};
}
export const alertLabels = {
  proposal: "Propostas comerciais",
  finance: "Orçamento de IA",
  incident: "Supervisor de IA",
  entry: "Novo lead",
  review: "Contato para revisar",
  task: "Tarefas",
  mention: "Menções em tarefas",
  crmMention: "Menções no CRM",
  followup: "Follow-ups",
  offer: "Próximas ações",
};
const event = z.object({
  visible: z.boolean(),
  sound: z.boolean(),
  desktop: z.boolean(),
});
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const alertsSchema = z.object({
  events: z.preprocess(
    (v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? { proposal: { visible:true, sound:false, desktop:false }, finance: { visible: true, sound: false, desktop: false }, incident: { visible: true, sound: false, desktop: false }, ...v }
        : v,
    z.record(
      z.enum([
        "proposal",
        "finance",
        "incident",
        "entry",
        "review",
        "task",
        "mention",
        "crmMention",
        "followup",
        "offer",
      ]),
      event,
    ),
  ),
  tone: z.enum(["Suave", "Clássico", "Sem som"]).default("Suave"),
  volume: z.number().min(0).max(100).default(75),
  stacked: z.boolean().default(true),
  quiet: z.boolean(),
  from: clock,
  to: clock,
  left: z.boolean(),
  duration: z.enum(["0", "5", "10", "30"]),
});
export type Alerts = z.infer<typeof alertsSchema>;
export const defaultAlerts: Alerts = alertsSchema.parse({
  events: Object.fromEntries(
    Object.keys(alertLabels).map((k) => [
      k,
      { visible: true, sound: false, desktop: false },
    ]),
  ),
  quiet: false,
  from: "20:00",
  to: "08:00",
  left: false,
  duration: "0",
});
export function quietNow(p: Alerts, date = new Date()) {
  const t = date.toTimeString().slice(0, 5);
  return (
    p.quiet &&
    (p.from <= p.to ? t >= p.from && t < p.to : t >= p.from || t < p.to)
  );
}
export const companyLabels = {
  segment: "Segmento",
  legal: "Razão social",
  trade: "Nome fantasia",
  document: "CPF ou CNPJ",
  phone: "Telefone",
  whatsapp: "WhatsApp",
  email: "E-mail comercial",
  finance: "E-mail financeiro",
  site: "Site",
  address: "Endereço",
  city: "Cidade",
  state: "Estado",
  zip: "CEP",
  social: "Redes sociais",
};
const email = z.union([z.literal(""), z.email().max(160)]);
export const companySchema = z.object({
  segment: text.default(""),
  legal: text,
  trade: text,
  document: text,
  phone: text,
  whatsapp: text,
  email,
  finance: email,
  site: text,
  address: text,
  city: text,
  state: text,
  zip: text,
  social: text,
});
export const emptyCompany = companySchema.parse(
  Object.fromEntries(Object.keys(companyLabels).map((k) => [k, ""])),
);
export const fieldTypes = [
  "Texto",
  "Número",
  "Moeda",
  "Data",
  "Sim ou não",
  "Seleção",
] as const;
const id = z.uuid();
export const directorySchema = z
  .array(
    z.object({
      id,
      name: text.min(1),
      type: z.enum(fieldTypes),
      entity: z.enum(["Contatos", "Empresas", "Negociações"]),
      options: z.string().max(800),
      manager: z.string().max(128).optional(),
      channel: text.optional(),
      members: z.array(z.string().max(128)).max(500),
      active: z.boolean(),
    }),
  )
  .max(150)
  .superRefine((rows, ctx) => {
    if (
      new Set(rows.map((r) => r.id)).size !== rows.length ||
      new Set(rows.map((r) => r.entity + "-" + r.name.toLowerCase())).size !==
        rows.length
    )
      ctx.addIssue({ code: "custom", message: "Existem cadastros repetidos." });
    for (const row of rows)
      if (row.type === "Seleção" && !row.options.trim())
        ctx.addIssue({
          code: "custom",
          message: "Informe as opções de seleção.",
        });
  });
export type Directory = z.infer<typeof directorySchema>;
const rate = z.number().min(0).max(1000000);
export const budgetSchema = z.object({
  limit: rate,
  threshold: z.number().int().min(1).max(100),
  replies: rate,
  voice: rate,
  transcripts: rate,
  summaries: rate,
});
export type Budget = z.infer<typeof budgetSchema>;
export const initialBudget: Budget = {
  limit: 0,
  threshold: 80,
  replies: 0,
  voice: 0,
  transcripts: 0,
  summaries: 0,
};
export const preferences = z.discriminatedUnion("section", [
  z.object({ section: z.literal("portal-login"), value: loginSchema.nullable() }),
  z.object({ section: z.literal("login"), value: loginSchema.nullable() }),
  z.object({ section: z.literal("budget"), value: budgetSchema }),
  z.object({ section: z.literal("company"), value: companySchema }),
  z.object({ section: z.literal("alerts"), value: alertsSchema }),
  z.object({
    section: z.enum(["fields", "sources", "departments"]),
    value: directorySchema,
  }),
]);
export type Preference = z.infer<typeof preferences>;
export const labels = {
  budget: "Orçamento de IA",
  company: "Empresa",
  login: "Tela de login",
  "portal-login": "Acesso ao portal do cliente",
  alerts: "Notificações",
  fields: "Campos personalizados",
  sources: "Origens",
  departments: "Departamentos",
};
