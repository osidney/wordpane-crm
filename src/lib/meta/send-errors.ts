/**
 * Traduce el error de envío de Meta a algo que el operador pueda ACCIONAR.
 *
 * Meta manda el motivo en inglés y en jerga propia ("User's number is part of
 * an experiment"), y el CRM lo guardaba sin mostrarlo: el mensaje fallido solo
 * enseñaba un triángulo mudo. Aquí se convierte en una frase que dice qué
 * pasó y qué hacer, conservando el código para poder rastrearlo en la
 * documentación de Meta.
 */

const DESCRIPTIONS: Record<number, string> = {
  130472:
    "A Meta incluiu o número do destinatário em um experimento que bloqueia mensagens de MARKETING. Tente um modelo de categoria UTILITY ou use outro número.",
  131049:
    "A Meta limitou o envio de mensagens de marketing para este destinatário. Aguarde ou use um modelo de categoria UTILITY.",
  131047:
    "A última mensagem do cliente foi recebida há mais de 24 horas. Use um modelo aprovado para retomar a conversa.",
  131048:
    "A Meta limitou o envio por suspeita de spam. Reduza a frequência e verifique a qualidade do número.",
  131026:
    "O destinatário não pode receber mensagens pelo WhatsApp. Confira o número e se a conta aceita mensagens de empresas.",
  131031:
    "A Meta restringiu a conta do WhatsApp Business. Consulte o Gerenciador do WhatsApp.",
  131030:
    "No modo de teste, o destinatário precisa estar na lista de números permitidos do aplicativo.",
  130429:
    "O limite de mensagens por segundo da Meta foi atingido. Aguarde e tente novamente.",
  132000:
    "A quantidade de variáveis enviadas não corresponde à quantidade exigida pelo modelo.",
  132001:
    "A Meta não encontrou o modelo no idioma selecionado. Sincronize os modelos e verifique se ele continua aprovado.",
  132005:
    "O texto traduzido do modelo excede o limite de caracteres da Meta.",
  132007:
    "O conteúdo do modelo viola as políticas da Meta.",
  132012:
    "Os parâmetros do modelo estão em um formato diferente do exigido pela Meta.",
  132015:
    "O envio está pausado porque a Meta suspendeu o modelo por baixa qualidade.",
  132016:
    "A Meta desativou o modelo por baixa qualidade.",
  133010: "O número não está registrado na Cloud API.",
  368: "A Meta bloqueou este número temporariamente por violação de políticas.",
};

/**
 * @param code   Código numérico de Meta (`errors[0].code`), si vino.
 * @param detail Texto crudo de Meta, como respaldo cuando el código es nuevo.
 */
export function describeSendError(
  code: number | null | undefined,
  detail?: string | null
): string {
  const known = code != null ? DESCRIPTIONS[code] : undefined;
  // `||` y no `??`: Meta a veces manda el texto vacío o en blanco, y un
  // mensaje de error vacío es tan inútil como el triángulo mudo.
  const base = known || detail?.trim() || "Meta recusou o envio";
  return code != null ? `${base} (Meta ${code})` : base;
}
