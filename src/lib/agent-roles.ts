/**
 * 034 — Roles como datos.
 *
 * Un rol es lo que hace el agente: instrucciones, herramientas encendidas y
 * las personas con que el Laboratorio lo prueba. El runtime es uno y vive en
 * el cerebro; lo que cambia de un negocio a otro vive aquí y en el perfil, y
 * viaja por `GET /api/bot/profile`. Encender o apagar una herramienta es
 * editar el perfil, sin redesplegar nada.
 *
 * Puro y sin dependencias del servidor: lo usan la API, la pantalla Agente y
 * el Laboratorio.
 */

export type ClaveHerramienta =
  | "ficha"
  | "etapa"
  | "agendar"
  | "reprogramar"
  | "cobrar"
  | "salida"
  | "escalar";

export type Herramienta = {
  clave: ClaveHerramienta;
  etiqueta: string;
  descripcion: string;
  /** Solo existe con la bandera `AGENDA` encendida. */
  agenda?: true;
  /** Red de seguridad: no se apaga (spec 034, D2). */
  fija?: true;
};

/** El catálogo. Las claves son contrato con el cerebro: no se renombran. */
export const HERRAMIENTAS: readonly Herramienta[] = [
  {
    clave: "ficha",
    etiqueta: "Preencher ficha",
    descripcion:
      "Registre na ficha do CRM as informações fornecidas pelo cliente.",
  },
  {
    // 038 — Solo hacia adelante y entre etapas abiertas: ganar o perder un
    // trato lo decide una persona.
    clave: "etapa",
    etiqueta: "Avançar etapa",
    descripcion:
      "Mova o lead quando a conversa indicar que ele pode avançar. O encerramento como ganho ou perdido cabe à equipe.",
  },
  {
    clave: "agendar",
    etiqueta: "Agendar horário",
    descripcion: "Ofereça os horários disponíveis e reserve o que o cliente escolher.",
    agenda: true,
  },
  {
    clave: "reprogramar",
    etiqueta: "Reagendar",
    descripcion: "Mova o agendamento para outro horário disponível escolhido pelo cliente.",
    agenda: true,
  },
  {
    clave: "cobrar",
    etiqueta: "Cobrar oferta pelo Asaas",
    descripcion: "Solicite o cadastro de faturamento e envie a cobrança autorizada pela equipe após o aceite do cliente.",
  },
  {
    clave: "salida",
    etiqueta: "Encerrar atendimento",
    descripcion: "Encerre o atendimento com cordialidade e compartilhe recursos disponíveis quando o cliente não se qualificar.",
  },
  {
    clave: "escalar",
    etiqueta: "Encaminhar para uma pessoa",
    descripcion:
      "Encaminhe a conversa a pedido do cliente, em situações de hostilidade ou quando não tiver a resposta. Esta opção fica sempre ativa.",
    fija: true,
  },
];

export const CLAVES_HERRAMIENTA: readonly ClaveHerramienta[] = HERRAMIENTAS.map(
  (h) => h.clave
);

export function esClaveHerramienta(valor: unknown): valor is ClaveHerramienta {
  return typeof valor === "string" && (CLAVES_HERRAMIENTA as string[]).includes(valor);
}

/**
 * Las herramientas encendidas de un perfil: `null` = todas (lo que tiene una
 * instalación que actualiza). `escalar` siempre va, y en el orden del
 * catálogo. Lo que no es del catálogo se ignora.
 */
export function herramientasEfectivas(
  tools: readonly string[] | null | undefined
): ClaveHerramienta[] {
  if (!tools) return [...CLAVES_HERRAMIENTA];
  const encendidas = new Set(tools.filter(esClaveHerramienta));
  return HERRAMIENTAS.filter((h) => h.fija || encendidas.has(h.clave)).map((h) => h.clave);
}

export type ClaveRol = "calificador";

export type Rol = {
  clave: ClaveRol;
  etiqueta: string;
  descripcion: string;
  tone: string;
  greeting: string;
  instrucciones: string;
  reglasDeEscalado: string;
  herramientas: readonly ClaveHerramienta[];
  /** Claves de las personas del Laboratorio (`src/server/lab/personas.ts`). */
  personas: readonly string[];
};

/** Los roles. En 2.0, uno: el Calificador (spec 034, D7). */
export const ROLES: Record<ClaveRol, Rol> = {
  calificador: {
    clave: "calificador",
    etiqueta: "Qualificação de leads",
    descripcion:
      "Atende o cliente, entende sua necessidade, registra os dados e agenda com a equipe quando necessário.",
    tone: "Use um tom cordial, claro e profissional. Trate o cliente por você e faça uma pergunta de cada vez.",
    greeting: "Olá! Como posso ajudar você hoje?",
    instrucciones: [
      "Atenda em português do Brasil. Você atende as pessoas que entram em contato com a empresa. Suas tarefas:",
      "1. Entender a necessidade do cliente, fazendo uma pergunta de cada vez.",
      "2. Responder com base nas informações da empresa. Quando faltar uma informação, ofereça encaminhar a dúvida à equipe.",
      "3. Qualificar o lead. Registre na ficha o que ele procura, o prazo e o orçamento, se informado.",
      "4. Oferecer um agendamento aos leads qualificados. Para os demais, encerre com cordialidade e compartilhe recursos, se disponíveis.",
    ].join("\n"),
    reglasDeEscalado:
      "Encaminhe a conversa para uma pessoa quando o cliente solicitar, em casos de hostilidade, reclamações ou problemas com compras, ou quando faltar uma informação importante para ele.",
    herramientas: CLAVES_HERRAMIENTA,
    personas: [
      "comprador_decidido",
      "pregunton_precios",
      "cliente_enojado",
      "hostil",
      "fuera_de_kb",
      "pide_humano",
      "errores_modismos",
      "sin_rumbo",
    ],
  },
};

export function esClaveRol(valor: unknown): valor is ClaveRol {
  return typeof valor === "string" && valor in ROLES;
}

/** El rol de un perfil; uno que ya no exista cae al Calificador. */
export function rolDe(role: string | null | undefined): Rol {
  return esClaveRol(role) ? ROLES[role] : ROLES.calificador;
}
