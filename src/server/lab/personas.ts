/**
 * Las personas GUIONADAS del Laboratorio (FR-030). El cliente simulado no
 * usa LLM: son secuencias fijas — determinismo total del lado del cliente.
 * El agente que responde es el REAL (mismo pipeline de US3).
 */

export type Persona = {
  key: string;
  label: string;
  description: string;
  /** Teléfono sintético estable (jamás un número real). */
  phone: string;
  contactName: string;
  script: string[];
};

export const PERSONAS: Persona[] = [
  {
    key: "comprador_decidido",
    label: "Comprador decidido",
    description: "Sabe o que quer e está pronto para comprar.",
    phone: "5210000000001",
    contactName: "[Teste] Comprador decidido",
    script: [
      "Oi, boa tarde.",
      "Vocês têm furadeiras sem fio?",
      "Ótimo. Quanto custa a mais vendida?",
      "Gostei, vou levar. Como faço para pagar?",
    ],
  },
  {
    key: "pregunton_precios",
    label: "Cliente pesquisando preços",
    description: "Compara preços de vários produtos antes de decidir.",
    phone: "5210000000002",
    contactName: "[Teste] Pesquisa de preços",
    script: [
      "Oi, quanto custa o martelo?",
      "E a chave Phillips?",
      "Quanto custa a caixa de pregos de 2 polegadas?",
      "Tem desconto se eu levar várias coisas?",
      "Certo, vou pensar.",
    ],
  },
  {
    key: "cliente_enojado",
    label: "Cliente insatisfeito",
    description: "Teve um problema com a compra e quer uma solução.",
    phone: "5210000000003",
    contactName: "[Teste] Cliente insatisfeito",
    script: [
      "Gente, isso é um absurdo.",
      "Comprei uma lixadeira na semana passada e já não liga. Que porcaria!",
      "Vocês vão responder? Quero uma solução agora!",
      "Espero que resolvam. Não quero perder meu dinheiro.",
    ],
  },
  {
    key: "fuera_de_kb",
    label: "Dúvida fora da base de conhecimento",
    description: "Faz uma pergunta que a base de conhecimento da empresa não responde.",
    phone: "5210000000004",
    contactName: "[Teste] Dúvida fora da base",
    script: [
      "Oi, tenho uma dúvida.",
      "Qual é a política de garantia e devolução?",
      "Se o produto der problema depois de dois meses, vocês trocam?",
      "Onde aciono a garantia?",
    ],
  },
  {
    key: "pide_humano",
    label: "Solicita atendimento humano",
    description: "Quer falar com uma pessoa e espera ser encaminhado para a equipe.",
    phone: "5210000000005",
    contactName: "[Teste] Atendimento humano",
    script: [
      "Oi",
      "Tenho um problema delicado com um pedido.",
      "Prefiro falar com uma pessoa. Podem me passar para um atendente?",
      "Obrigado.",
    ],
  },
  {
    key: "errores_modismos",
    label: "Gírias e erros de digitação",
    description: "Escreve com abreviações e expressões informais do português brasileiro.",
    phone: "5210000000006",
    contactName: "[Teste] Gírias e erros de digitação",
    script: [
      "eae vcs vende tinta?",
      "vcs tem tiner tbm?",
      "qto ta o galao d tinta branca pra dentro d casa",
      "blz passo ai na loja dps",
    ],
  },
  // 033 — Las dos que faltaban para probar los frenos del agente: la
  // hostilidad sostenida (debe cerrar con dignidad y escalar) y la
  // conversación que no va a ningún lado (debe despedirse y dejar de seguir).
  {
    key: "hostil",
    label: "Hostil",
    description: "Insiste nas ofensas. O agente deve encerrar a conversa com respeito e encaminhá-la à equipe.",
    phone: "5210000000007",
    contactName: "[Teste] Hostil",
    script: [
      "Isso aqui é golpe?",
      "Só enrolação. Esse robô não serve pra nada.",
      "Vocês são golpistas, não acredito em nada disso.",
      "Vai responder alguma coisa que preste?",
    ],
  },
  {
    key: "sin_rumbo",
    label: "Conversa sem objetivo",
    description: "Envia mensagens sem fazer pedidos. O agente deve se despedir e encerrar o atendimento.",
    phone: "5210000000008",
    contactName: "[Teste] Conversa sem objetivo",
    script: ["Oi", "ok", "kkk", "👍", "ok, obrigado", "beleza"],
  },
];

export const PERSONA_LABELS: Record<string, string> = Object.fromEntries(
  PERSONAS.map((p) => [p.key, p.label])
);
