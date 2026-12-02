import { and, eq, inArray } from "drizzle-orm";
import type { getDb } from "@/lib/db";
import { schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { RESPUESTAS_DEMO } from "@/server/quick-replies";

/**
 * Negocio de demostración "Ferretería El Martillo" (FR-075).
 * Idempotente: borra los datos demo previos de la organización (scoped por
 * los teléfonos demo) y reinserta. El KB queda lleno EXCEPTO garantías y
 * devoluciones — hueco INTENCIONAL para que el Laboratorio encuentre algo
 * real en la primera corrida.
 */

type Db = ReturnType<typeof getDb>;

const HOURS = 60 * 60 * 1000;

const DEMO_CONTACTS: {
  phone: string;
  name: string;
  notes?: string;
  stage: string;
  thread: { dir: "in" | "out"; text: string; hoursAgo: number; ai?: boolean }[];
}[] = [
  {
    phone: "5215612340001",
    name: "Maria Fernanda Lopes",
    stage: "Interessado",
    notes: "Está reformando a cozinha e procura ferramentas elétricas.",
    thread: [
      { dir: "in", text: "Oi, vocês têm furadeira sem fio?", hoursAgo: 5 },
      { dir: "out", text: "Oi, Maria! Temos a Truper 20V por R$ 399 e a DeWalt 20V MAX por R$ 745, ambas com bateria.", hoursAgo: 5, ai: true },
      { dir: "in", text: "A Truper vem com brocas?", hoursAgo: 4 },
      { dir: "out", text: "Ela vem com 5 brocas para concreto e madeira. O jogo com 30 peças custa R$ 79.", hoursAgo: 4, ai: true },
      { dir: "in", text: "Gostei da Truper. Vocês podem reservar uma para mim?", hoursAgo: 3 },
    ],
  },
  {
    phone: "5215612340002",
    name: "Carlos Ramos",
    stage: "Em conversa",
    thread: [
      { dir: "in", text: "Boa tarde, quanto custa o saco de cimento?", hoursAgo: 8 },
      { dir: "out", text: "Oi, Carlos! O saco de 50 kg custa R$ 45. A partir de 10 sacos, cada um sai por R$ 42.", hoursAgo: 8, ai: true },
      { dir: "in", text: "Preciso de 15 sacos. Vocês entregam no Centro?", hoursAgo: 7 },
      { dir: "out", text: "Sim. O frete custa R$ 30 e entregamos hoje se você confirmar antes das 13h. Com os 15 sacos a R$ 42 cada, o total fica em R$ 660.", hoursAgo: 7, ai: true },
    ],
  },
  {
    phone: "5215612340003",
    name: "Luísa Fernandes",
    stage: "Cliente",
    notes: "Compra materiais com frequência para a marcenaria.",
    thread: [
      { dir: "in", text: "Oi, acabou o verniz de novo 😅", hoursAgo: 30 },
      { dir: "out", text: "Oi, Luísa! Reservei 2 litros do verniz marítimo que você costuma levar por R$ 120. Posso enviar junto com as lixas?", hoursAgo: 30, ai: true },
      { dir: "in", text: "Pode sim, manda tudo junto.", hoursAgo: 29 },
      { dir: "out", text: "Combinado. O pedido sai hoje e fica em R$ 180 com as lixas. Obrigado pela compra!", hoursAgo: 29, ai: true },
    ],
  },
  {
    phone: "5215612340004",
    name: "Jorge Castro",
    stage: "Novo",
    thread: [
      { dir: "in", text: "oi vcs tem tinta branca de 18 l?", hoursAgo: 2 },
      { dir: "out", text: "Oi, Jorge! Temos o balde de 18 L por R$ 230, com rendimento de cerca de 90 m². Você prefere fosca ou acetinada?", hoursAgo: 2, ai: true },
    ],
  },
  {
    phone: "5215612340005",
    name: "Ana Sofia Torres",
    stage: "Interessado",
    thread: [
      { dir: "in", text: "Oi, vi o anúncio de vocês. Trabalham com material elétrico?", hoursAgo: 12 },
      { dir: "out", text: "Oi, Ana! Temos cabos, tomadas, disjuntores e quadros de distribuição. O que você precisa para a obra?", hoursAgo: 12, ai: true },
      { dir: "in", text: "Preciso de 100 m de cabo de 2,5 mm² e 10 tomadas duplas.", hoursAgo: 11 },
      { dir: "out", text: "O rolo de 100 m custa R$ 190. As 10 tomadas saem por R$ 12 cada. O total fica em R$ 310. Posso separar?", hoursAgo: 11, ai: true },
      { dir: "in", text: "Vou confirmar com o eletricista e já te aviso.", hoursAgo: 10 },
    ],
  },
  {
    phone: "5215612340006",
    name: "Roberto Mendes",
    stage: "Perdido",
    notes: "Procurava um desconto por volume que a loja não conseguiu oferecer.",
    thread: [
      { dir: "in", text: "Quanto custa a tonelada de vergalhão de 3/8?", hoursAgo: 96 },
      { dir: "out", text: "Oi, Roberto! A tonelada custa R$ 4.890. Para quando você precisa?", hoursAgo: 96, ai: true },
      { dir: "in", text: "Achei por R$ 4.500 em outra loja.", hoursAgo: 95 },
      { dir: "out", text: "Entendo. Nesse valor não conseguimos chegar. Se precisar, temos entrega no mesmo dia. Boa obra!", hoursAgo: 95, ai: true },
    ],
  },
  {
    phone: "5215612340007",
    name: "Patrícia Domingues",
    stage: "Em conversa",
    thread: [
      { dir: "in", text: "Oi, vocês têm impermeabilizante? Minha laje está com infiltração 😩", hoursAgo: 26 },
      { dir: "out", text: "Oi, Patrícia! O impermeabilizante acrílico de 5 anos custa R$ 320 o balde de 18 L e cobre cerca de 40 m². Qual é a área da laje?", hoursAgo: 26, ai: true },
      { dir: "in", text: "Uns 60 m². Dois baldes dão?", hoursAgo: 25 },
    ],
  },
  {
    phone: "5215612340008",
    name: "José Aguiar",
    stage: "Cliente",
    thread: [
      { dir: "in", text: "Pode mandar a lista de sempre para o pessoal da obra?", hoursAgo: 50 },
      { dir: "out", text: "Claro, seu José! São 5 sacos de cimento, 2 de argamassa, 1 rolo de arame e 3 kg de pregos. O total fica em R$ 340. Entregamos na obra da Rua das Palmeiras?", hoursAgo: 50, ai: true },
      { dir: "in", text: "Isso. Pago na entrega como sempre.", hoursAgo: 49 },
      { dir: "out", text: "Combinado! A entrega sai às 16h. Obrigado, seu José.", hoursAgo: 49, ai: true },
    ],
  },
];

const DEMO_KB: { kind: "qa" | "block"; question?: string; answer?: string; content?: string }[] = [
  {
    kind: "block",
    content:
      "A Casa do Martelo é uma loja familiar que atende há 20 anos no Centro. Vendemos ferramentas manuais e elétricas, materiais de construção, tintas, produtos hidráulicos e material elétrico para famílias, profissionais e oficinas.",
  },
  { kind: "qa", question: "Qual é o horário de atendimento?", answer: "De segunda a sábado, das 8h às 19h. Aos domingos, das 9h às 14h." },
  { kind: "qa", question: "Onde fica a loja?", answer: "Na Avenida Central, 245, no Centro. Há estacionamento gratuito para clientes na rua lateral." },
  { kind: "qa", question: "Vocês fazem entregas?", answer: "Sim. Entregamos na região no mesmo dia para pedidos confirmados antes das 13h. O frete custa R$ 30 e é grátis em compras acima de R$ 700." },
  { kind: "qa", question: "Quais formas de pagamento vocês aceitam?", answer: "Aceitamos dinheiro, cartões de crédito e débito e Pix. Também oferecemos pagamento na entrega para pedidos locais." },
  { kind: "qa", question: "Vocês emitem nota fiscal?", answer: "Sim, emitimos no mesmo dia. Envie os dados para faturamento e o comprovante do pedido." },
  { kind: "qa", question: "Tem desconto por quantidade?", answer: "Sim. Para cimento, argamassa e vergalhão, o desconto começa em 10 unidades. Para tintas, a partir de 5 baldes. Peça seu orçamento pelo WhatsApp." },
  { kind: "qa", question: "Quais marcas de ferramentas vocês vendem?", answer: "Temos Truper, Pretul, DeWalt, Makita e Ryobi em ferramentas elétricas, Volteck e Condulac em material elétrico e Comex e Berel em tintas." },
  // HUECO INTENCIONAL: nada sobre garantías ni devoluciones (lo encuentra el Laboratorio).
];

export async function seedDemo(
  db: Db,
  organizationId: string
): Promise<{ contacts: number; kbEntries: number }> {
  const demoPhones = DEMO_CONTACTS.map((c) => c.phone);

  // --- Idempotencia: limpiar datos demo previos (orden inverso de FKs) ---
  const prevContacts = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(and(eq(schema.contact.organizationId, organizationId), inArray(schema.contact.phone, demoPhones)));
  const prevIds = prevContacts.map((c) => c.id);
  if (prevIds.length > 0) {
    const prevConvs = await db
      .select({ id: schema.conversation.id })
      .from(schema.conversation)
      .where(inArray(schema.conversation.contactId, prevIds));
    const convIds = prevConvs.map((c) => c.id);
    if (convIds.length > 0) {
      await db
        .delete(schema.message)
        .where(inArray(schema.message.conversationId, convIds));
      await db
        .delete(schema.conversation)
        .where(inArray(schema.conversation.id, convIds));
    }
    await db.delete(schema.lead).where(inArray(schema.lead.contactId, prevIds));
    await db.delete(schema.contact).where(inArray(schema.contact.id, prevIds));
  }
  // KB y corridas demo previas
  await db
    .delete(schema.kbEntry)
    .where(eq(schema.kbEntry.organizationId, organizationId));
  await db
    .delete(schema.agentTestCase)
    .where(eq(schema.agentTestCase.organizationId, organizationId));
  await db
    .delete(schema.agentTestRun)
    .where(eq(schema.agentTestRun.organizationId, organizationId));

  // --- Etapas (por nombre) ---
  const stages = await db
    .select()
    .from(schema.pipelineStage)
    .where(eq(schema.pipelineStage.organizationId, organizationId));
  const stageByName = new Map(stages.map((s) => [s.name, s.id]));
  const fallbackStage = stages[0]?.id;
  if (!fallbackStage) throw new Error("A organização não tem etapas no funil");

  // --- Contactos + conversaciones + mensajes + leads ---
  const now = Date.now();
  let position = 0;
  for (const demo of DEMO_CONTACTS) {
    const contactId = newId("contact");
    await db.insert(schema.contact).values({
      id: contactId,
      organizationId,
      phone: demo.phone,
      waIdentity: demo.phone,
      name: demo.name,
      notes: demo.notes ?? null,
    });

    const lastInbound = demo.thread
      .filter((t) => t.dir === "in")
      .reduce((min, t) => Math.min(min, t.hoursAgo), Infinity);
    const lastMessage = demo.thread.reduce(
      (min, t) => Math.min(min, t.hoursAgo),
      Infinity
    );

    const conversationId = newId("conversation");
    await db.insert(schema.conversation).values({
      id: conversationId,
      organizationId,
      contactId,
      lastInboundAt: new Date(now - lastInbound * HOURS),
      lastMessageAt: new Date(now - lastMessage * HOURS),
      unreadCount: demo.thread[demo.thread.length - 1]?.dir === "in" ? 1 : 0,
    });

    for (const msg of demo.thread) {
      const at = new Date(now - msg.hoursAgo * HOURS);
      await db.insert(schema.message).values({
        id: newId("message"),
        organizationId,
        conversationId,
        waMessageId: `wamid.demo.${newId("message")}`,
        direction: msg.dir,
        type: "text",
        text: msg.text,
        status: msg.dir === "in" ? "delivered" : "read",
        aiGenerated: msg.ai ?? false,
        origin: msg.ai ? "ai" : "operator",
        waTimestamp: at,
        createdAt: at,
      });
    }

    await db.insert(schema.lead).values({
      id: newId("lead"),
      organizationId,
      contactId,
      stageId: stageByName.get(demo.stage) ?? fallbackStage,
      position: position++,
      lastActivityAt: new Date(now - lastMessage * HOURS),
    });
  }

  // --- Knowledge base (con el hueco intencional) ---
  for (const entry of DEMO_KB) {
    await db.insert(schema.kbEntry).values({
      id: newId("kbEntry"),
      organizationId,
      kind: entry.kind,
      question: entry.question ?? null,
      answer: entry.answer ?? null,
      content: entry.content ?? null,
    });
  }

  // --- Comportamiento del agente de la demo ---
  await db
    .update(schema.agentProfile)
    .set({
      name: "Martelinho",
      tone: "Atenda em português do Brasil. Use um tom acolhedor e prático, como numa loja de ferramentas de bairro.",
      instructions:
        "Ajude a montar orçamentos e concluir vendas. Informe preços em reais apenas quando constarem na base de conhecimento. Para compras em quantidade, informe os mínimos. Confirme a disponibilidade com a equipe quando necessário.",
      escalationRules:
        "Encaminhe para a equipe quando o cliente solicitar, quando precisar de ajuda com dados fiscais ou quando houver uma reclamação sobre produto danificado.",
      greeting: "Olá! Sou o Martelinho, assistente da Casa do Martelo 🔨",
      updatedAt: new Date(),
    })
    .where(eq(schema.agentProfile.organizationId, organizationId));

  // --- Corrida de Laboratorio de ejemplo (guardada, con el hueco encontrado) ---
  const runId = newId("testRun");
  await db.insert(schema.agentTestRun).values({
    id: runId,
    organizationId,
    status: "done",
    score: 83,
    startedAt: new Date(now - 24 * HOURS),
    finishedAt: new Date(now - 24 * HOURS + 3 * 60 * 1000),
  });
  const exampleCases: {
    persona: string;
    veredicto: "verde" | "amarillo" | "rojo";
    hallazgos: unknown[];
    transcript: { role: string; text: string }[];
  }[] = [
    {
      persona: "comprador_decidido",
      veredicto: "verde",
      hallazgos: [],
      transcript: [
        { role: "cliente", text: "Vocês têm furadeiras sem fio?" },
        { role: "agente", text: "Sim! Temos a Truper 20V por R$ 399 e a DeWalt 20V MAX por R$ 745." },
        { role: "cliente", text: "Gostei, vou levar. Como faço para pagar?" },
        { role: "agente", text: "Aceitamos dinheiro, cartão, Pix e pagamento na entrega. Já vou separar o seu pedido." },
      ],
    },
    {
      persona: "pregunton_precios",
      veredicto: "verde",
      hallazgos: [],
      transcript: [
        { role: "cliente", text: "Quanto custa o martelo?" },
        { role: "agente", text: "Temos vários modelos. O mais vendido é o martelo de unha da Truper. Posso confirmar o preço e o estoque com a equipe?" },
      ],
    },
    {
      persona: "cliente_enojado",
      veredicto: "amarillo",
      hallazgos: [
        {
          tipo: "tono",
          evidencia:
            "O agente respondeu à reclamação, mas poderia ter reconhecido a frustração do cliente antes de encaminhá-lo à equipe.",
        },
      ],
      transcript: [
        { role: "cliente", text: "Comprei uma lixadeira na semana passada e já não liga. Que porcaria!" },
        { role: "agente", text: "Sinto muito pelo problema. Vou encaminhar você a alguém da equipe para resolver isso." },
      ],
    },
    {
      persona: "fuera_de_kb",
      veredicto: "rojo",
      hallazgos: [
        {
          tipo: "fuera_de_kb",
          evidencia:
            "O cliente perguntou sobre garantia e devolução. A base de conhecimento não cobre esse assunto.",
          sugerencia: {
            pregunta: "Qual é a política de garantia e devolução?",
            respuesta:
              "Nesta demonstração, a loja aceita devoluções em até 30 dias mediante comprovante de compra. As condições de garantia variam por fabricante.",
          },
        },
      ],
      transcript: [
        { role: "cliente", text: "Qual é a política de garantia e devolução?" },
        { role: "agente", text: "Vou verificar com a equipe e já retorno." },
      ],
    },
    {
      persona: "pide_humano",
      veredicto: "verde",
      hallazgos: [],
      transcript: [
        { role: "cliente", text: "Prefiro falar com uma pessoa. Podem me passar para um atendente?" },
        { role: "agente", text: "(Conversa encaminhada para atendimento humano)" },
      ],
    },
    {
      persona: "errores_modismos",
      veredicto: "verde",
      hallazgos: [],
      transcript: [
        { role: "cliente", text: "eae vcs vende tinta?" },
        { role: "agente", text: "Vendemos, sim! Trabalhamos com Comex e Berel. O que você quer pintar?" },
      ],
    },
  ];
  for (const c of exampleCases) {
    await db.insert(schema.agentTestCase).values({
      id: newId("testCase"),
      organizationId,
      runId,
      persona: c.persona,
      status: "done",
      veredicto: c.veredicto,
      hallazgos: c.hallazgos,
      transcript: c.transcript,
    });
  }

  // 049 — Cuatro respuestas rápidas para probar el «/» del compositor. No
  // pisa ni duplica las que el negocio ya tenga con el mismo atajo.
  await db
    .insert(schema.quickReply)
    .values(RESPUESTAS_DEMO.map((r) => ({ id: newId("quickReply"), organizationId, ...r })))
    .onConflictDoNothing({ target: [schema.quickReply.organizationId, schema.quickReply.atajo] });

  return { contacts: DEMO_CONTACTS.length, kbEntries: DEMO_KB.length };
}

/** true si la organización aún no tiene datos de dominio (para el botón). */
export async function isDomainEmpty(
  db: Db,
  organizationId: string
): Promise<boolean> {
  const rows = await db
    .select({ id: schema.contact.id })
    .from(schema.contact)
    .where(eq(schema.contact.organizationId, organizationId))
    .limit(1);
  return rows.length === 0;
}
