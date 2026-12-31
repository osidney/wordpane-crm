import { parseWameIdentity, wameMessageId, type WameChannel } from "@/lib/wame";
import { getWameAccess } from "@/server/wame/settings";
import { sendWameText } from "@/server/wame/outbound";
import type { InstagramButtons } from "@/lib/instagram-automations";
import { bindMedia, recoverMedia, markMediaIssue, TRACK_SOURCE } from "@/server/uazapi/tracked-media";
import { feedbackOptions } from "@/lib/support-feedback";
import { isUazGroup, uazKey, uazRecipient, messageScope, PRIMARY_UAZ } from "@/lib/uaz-account";
import { groupMentionPayload, type GroupMention } from "@/lib/whatsapp-group-mentions";
import { groupRoster } from "@/server/uazapi/group-participants";
import { applyUazReceipt } from "@/server/uazapi/receipts";
import { uazCredentials } from "@/server/uazapi/settings";
import { rawUazId, uazSend, UazapiError, type UazapiAccess } from "@/server/uazapi/client";
import { interactivePayload, interactivePreview, type UazInteractive } from "@/lib/uazapi-interactive";
import { and, eq } from "drizzle-orm";
import {signatureInfo} from "./signatures";
import {signatureText,effectiveModel} from "@/lib/reply-signature";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { graphRequest, MetaApiError, normalizeRecipient } from "@/lib/meta/client";
import { destinatarioMeta, type Destinatario } from "@/lib/meta/destinatario";
import { publish } from "@/server/events/bus";
import {
  getCredentialsByOrg,
  markReconnectRequired,
  type Credentials,
} from "@/server/whatsapp/credentials";
import { isWindowOpen, replyWindow } from "@/server/inbox/window";
import { plainSocialText } from "@/lib/social-text";
import { IG_PREFIX } from "@/server/inbox/identity";
import {
  getInstagramCredentialsByOrg,
  markInstagramReconnectRequired,
  type InstagramCredentials,
} from "@/server/instagram/credentials";
import { sendInstagramText } from "@/server/instagram/send";
import { FB_PREFIX } from "@/server/inbox/identity";
import {
  getMessengerCredentialsByOrg,
  markMessengerReconnectRequired,
  type MessengerCredentials,
} from "@/server/messenger/credentials";
import { sendMessengerText } from "@/server/messenger/send";
import { TT_PREFIX } from "@/server/inbox/identity";
import {
  getTiktokCredentialsByOrg,
  markTiktokReconnectRequired,
  type TiktokCredentials,
} from "@/server/tiktok/credentials";
import { sendTiktokText } from "@/server/tiktok/send";
import { prepararAudioSaliente } from "@/server/whatsapp/nota-de-voz";
import {
  cabeOtroMensaje,
  salientesDesdeElUltimoEntrante,
} from "@/server/inbox/outbound-cap";
import {
  capabilitiesFor,
  outboundLimitMessage,
  textFits,
  textLimitMessage,
  windowClosedMessage,
  windowMsFor,
  aiWindowClosedMessage,
} from "@/server/channels/capabilities";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { serializeMessage } from "@/server/inbox/ingest";
import { conCita, type CitaEncontrada } from "@/server/inbox/quotes";
import {
  saveMediaFile,
  readMediaFile,
  uploadGraphMedia,
  validateOutgoing,
} from "@/server/whatsapp/media";

/** Error tipado del envío; `code` mapea a HTTP en la capa de API. */
export class SendError extends Error {
  code:
    | "sandbox_violation"
    | "not_connected"
    | "reconnect_required"
    | "window_closed"
    /** 022: el canal no admite más mensajes hasta que el cliente escriba. */
    | "message_limit"
    /** 022: el texto no cabe en el canal de esa conversación. */
    | "text_too_long"
    | "meta_error"
    | "meta_unavailable"
    | "upload_failed"
    /** 039: el mensaje a citar no es de aquí, no salió a la plataforma, o el canal no cita. */
    | "reply_unavailable"
    | "invalid_group_mentions";
  /** 008: presente cuando el fallo ocurrió TRAS persistir el mensaje (failed). */
  buttonRejected?: boolean;
  providerRejectionStatus?: number;
  deliveryUnconfirmed?: boolean;
  messageId?: string;
  /** 068: código numérico de Meta (`errors[0].code`) cuando el rechazo vino de Graph. */
  metaCode?: number | null;

  constructor(
    code: SendError["code"],
    message: string,
    opts?: { metaCode?: number | null }
  ) {
    super(message);
    this.name = "SendError";
    this.code = code;
    this.metaCode = opts?.metaCode ?? null;
  }
}

export class VoiceReplyPaused extends Error {}

async function checkSupervisor(org:string, conversation:string) {
  const [blocked]=await getSql()`select 1 from agent_incident
    where organization_id=${org} and conversation_id=${conversation} and paused and resolved_at is null limit 1`;
  if (blocked) throw new VoiceReplyPaused("O Supervisor pausou a IA até a resolução do incidente.");
}

type SendResult = { messageId: string };

type SendTarget = {
  wame?: { id: string; channel: WameChannel };
  uazapi?: UazapiAccess;
  conversation: typeof schema.conversation.$inferSelect;
  /** null cuando el destino no es WhatsApp (014). */
  credentials: Credentials | null;
  /** El destinatario en la forma que Meta espera: `to` o `recipient`. */
  destinatario: Destinatario;
  /** El identificador a secas, para lo que no arma un payload de Graph. */
  recipient: string;
  /** 014: presente solo en conversaciones de Instagram. */
  instagram?: InstagramCredentials;
  /** 017: presente solo en conversaciones de Messenger. */
  messenger?: MessengerCredentials;
  /** 022: presente solo en conversaciones de TikTok. */
  tiktok?: TiktokCredentials;
  /**
   * 024: el envío sale con la etiqueta de agente humano. Lo decide el
   * pre-vuelo (`assertReplyWindow`), no cada canal por su cuenta.
   */
  humanAgentTag?: boolean;
};

/**
 * 024 — La puerta de la ventana para los canales con extensión humana
 * (Instagram y Messenger). Devuelve si el envío lleva la etiqueta.
 *
 * - Dentro de la ventana normal escribe cualquiera.
 * - Después, y hasta el tope de la extensión, solo una persona, con la
 *   etiqueta. La IA no: Meta reserva esa etiqueta a agentes humanos.
 * - Pasado el tope (o sin ningún mensaje del cliente) no escribe nadie, y se
 *   dice aquí en vez de dejar que la plataforma rechace el envío con un error
 *   que el operador no entiende.
 */
function assertReplyWindow(
  conversation: SendTarget["conversation"],
  aiGenerated: boolean
): boolean {
  const w = replyWindow(conversation.channel, conversation.lastInboundAt);
  if (!w.operatorOpen) {
    throw new SendError("window_closed", windowClosedMessage(conversation.channel));
  }
  if (aiGenerated && !w.standardOpen) {
    throw new SendError("window_closed", aiWindowClosedMessage(conversation.channel));
  }
  return w.humanAgentTag;
}

/**
 * Pre-flight común de todo envío por la conversación (008): existencia +
 * tenant, sandbox del Laboratorio (ASERCIÓN DURA, FR-031: jamás toca la API
 * real), ventana de 24 h, credenciales y destinatario.
 */
export async function prepareSend(
  conversationId: string,
  organizationId: string,
  /** 024: quién escribe decide si puede usar la extensión humana. */
  aiGenerated: boolean = false,
  schedulingWhatsApp: boolean | "group-message" = false
): Promise<SendTarget> {
  const db = getDb();
  const rows = await db
    .select({
      conversation: schema.conversation,
      contact: schema.contact,
    })
    .from(schema.conversation)
    .innerJoin(
      schema.contact,
      eq(schema.conversation.contactId, schema.contact.id)
    )
    .where(eq(schema.conversation.id, conversationId))
    .limit(1);
  const row = rows[0];
  if (!row || row.conversation.organizationId !== organizationId) {
    throw new SendError("meta_error", "Conversa não encontrada");
  }

  if (row.conversation.isTest) {
    throw new SendError(
      "sandbox_violation",
      "Esta conversa é de teste. O Laboratório bloqueia envios reais."
    );
  }

  // A origem define a única rota possível. Nunca tentar outra conta em caso de falha.
  if (row.contact.waIdentity?.startsWith("wame:") || row.conversation.channel === "telegram") {
    const route = parseWameIdentity(row.contact.waIdentity);
    if (!route || route.channel !== row.conversation.channel || route.channel !== row.contact.channel ||
        row.contact.organizationId !== organizationId)
      throw new SendError("not_connected", "Não foi possível confirmar a origem desta conversa WAME.");
    if (schedulingWhatsApp)
      throw new SendError("not_connected", "Agende somente mensagens de texto pela WAME.");
    if (!(await getWameAccess(organizationId, route.id, route.channel))?.confirmed)
      throw new SendError("not_connected", "Confira a instância e o canal em Configurações → Canais → WAME.");
    if (!replyWindow(route.channel, row.conversation.lastInboundAt).standardOpen)
      throw new SendError("window_closed", "Aguarde uma nova mensagem do contato para responder pela WAME.");
    return {
      conversation: row.conversation, credentials: null,
      recipient: route.peer, destinatario: { to: route.peer },
      wame: { id: route.id, channel: route.channel },
    };
  }

  // 014: Instagram tiene su propio transporte, su propia ventana y NO tiene
  // plantillas. Se resuelve antes que las credenciales de WhatsApp para no
  // exigirle a una instancia de solo-Instagram un numero conectado.
  if (row.conversation.channel === "instagram") {
    // Una conversacion de un canal apagado puede existir (se apago despues de
    // recibirla): falla claro en vez de intentar un transporte que no aplica.
    if (!(await enabledChannelsForOrg(organizationId)).has("instagram")) {
      throw new SendError(
        "not_connected",
        "O canal do Instagram está desativado nesta instalação"
      );
    }
    const igCreds = await getInstagramCredentialsByOrg(organizationId);
    if (!igCreds) {
      throw new SendError(
        "not_connected",
        "Não há conta do Instagram conectada"
      );
    }
    if (igCreds.status === "reconnect_required") {
      throw new SendError(
        "reconnect_required",
        "O token do Instagram expirou: religar a conta em Configuração"
      );
    }
    const igRecipient = row.contact.waIdentity.startsWith(IG_PREFIX)
      ? row.contact.waIdentity.slice(IG_PREFIX.length)
      : row.contact.waIdentity;
    const humanAgentTag = assertReplyWindow(row.conversation, aiGenerated);
    return {
      humanAgentTag,
      conversation: row.conversation,
      credentials: null,
      // Instagram no pasa por la Graph API de WhatsApp; el campo existe para
      // cumplir el tipo y su camino de envío no lo mira.
      destinatario: { to: igRecipient },
      recipient: igRecipient,
      instagram: igCreds,
    };
  }

  // 017: Messenger, mismo trato que Instagram: transporte propio, ventana
  // propia (con etiqueta fuera de ella) y sin plantillas.
  if (row.conversation.channel === "messenger") {
    if (!(await enabledChannelsForOrg(organizationId)).has("messenger")) {
      throw new SendError(
        "not_connected",
        "O canal do Messenger está desativado nesta instalação"
      );
    }
    const fbCreds = await getMessengerCredentialsByOrg(organizationId);
    if (!fbCreds) {
      throw new SendError(
        "not_connected",
        "Não há página do Facebook conectada"
      );
    }
    if (fbCreds.status === "reconnect_required") {
      throw new SendError(
        "reconnect_required",
        "O token da página expirou: religa o Messenger em Configuração"
      );
    }
    const fbRecipient = row.contact.waIdentity.startsWith(FB_PREFIX)
      ? row.contact.waIdentity.slice(FB_PREFIX.length)
      : row.contact.waIdentity;
    const humanAgentTag = assertReplyWindow(row.conversation, aiGenerated);
    return {
      humanAgentTag,
      conversation: row.conversation,
      credentials: null,
      // Messenger tampoco pasa por la Graph API de WhatsApp.
      destinatario: { to: fbRecipient },
      recipient: fbRecipient,
      messenger: fbCreds,
    };
  }

  // 022: TikTok. Transporte propio (Zernio) y los dos límites que ningún otro
  // canal tiene: la ventana no se puede reabrir, y admite un número contado de
  // mensajes desde el último entrante. Los dos se preguntan a las capacidades
  // y se comprueban AQUÍ, antes de llamar a nadie: el envío que la plataforma
  // rechazaría no sale, y falla con un motivo que el operador entiende.
  if (row.conversation.channel === "tiktok") {
    if (!(await enabledChannelsForOrg(organizationId)).has("tiktok")) {
      throw new SendError(
        "not_connected",
        "O canal do TikTok está desativado nesta instalação"
      );
    }
    const ttCreds = await getTiktokCredentialsByOrg(organizationId);
    if (!ttCreds) {
      throw new SendError("not_connected", "Não há conta de TikTok conectada");
    }
    if (ttCreds.status === "reconnect_required") {
      throw new SendError(
        "reconnect_required",
        "A chave de Zernio parou de servir: religar TikTok em Configuração"
      );
    }
    if (
      !isWindowOpen(
        row.conversation.lastInboundAt,
        new Date(),
        windowMsFor("tiktok")
      )
    ) {
      throw new SendError("window_closed", windowClosedMessage("tiktok"));
    }
    const enviados = await salientesDesdeElUltimoEntrante(
      organizationId,
      conversationId
    );
    if (!cabeOtroMensaje("tiktok", enviados)) {
      throw new SendError("message_limit", outboundLimitMessage("tiktok"));
    }
    const ttRecipient = row.contact.waIdentity.startsWith(TT_PREFIX)
      ? row.contact.waIdentity.slice(TT_PREFIX.length)
      : row.contact.waIdentity;
    return {
      conversation: row.conversation,
      credentials: null,
      // TikTok tampoco pasa por la Graph API de WhatsApp.
      destinatario: { to: ttRecipient },
      recipient: ttRecipient,
      tiktok: ttCreds,
    };
  }

  const key = uazKey(row.contact.waIdentity);
  const uazapi = await uazCredentials(organizationId, key);
  if (isUazGroup(row.contact.waIdentity) && (!uazapi?.groupsEnabled || aiGenerated || schedulingWhatsApp === true)) {
    throw new SendError("not_connected", "Confira se as conversas em grupo estão ativas nesta conexão Uazapi. Grupos são atendidos pela equipe.");
  }
  if (!uazapi && key !== PRIMARY_UAZ) throw new SendError("not_connected", "Reconecte a conta Uazapi desta conversa.");
  if (uazapi) {
    if (uazapi.sync?.mode === "selective") {
      const [grant] = await getSql()`select 1 from uaz_sync_grant where organization_id=${organizationId}
        and account_key=${key} and contact_id=${row.contact.id} limit 1`;
      if (!grant || row.contact.archivedAt)
        throw new SendError("not_connected", "Esta conversa precisa ser liberada pelo WhatsApp da conta.");
    }
    if (!uazapi.connected) throw new SendError("reconnect_required", "Vincule a instância Uazapi ao WhatsApp em Configurações.");
    const recipient = uazRecipient(row.contact.phone, row.contact.waIdentity);
    if (!recipient) throw new SendError("meta_error", "Este contato não tem telefone ou identificador Uazapi.");
    return {conversation:row.conversation,credentials:null,recipient,destinatario:{to:recipient},uazapi};
  }

  // El nucleo no decide la politica: la consulta. WhatsApp exige plantilla
  // fuera de ventana; Instagram etiqueta y sigue; otro canal podria no tener
  // ventana en absoluto.
  const caps = capabilitiesFor(row.conversation.channel);
  if (
    !schedulingWhatsApp && caps.windowMs !== null &&
    caps.outsideWindow === "template" &&
    !isWindowOpen(row.conversation.lastInboundAt)
  ) {
    throw new SendError(
      "window_closed",
      windowClosedMessage(row.conversation.channel)
    );
  }

  const credentials = await getCredentialsByOrg(organizationId);
  if (!credentials) {
    throw new SendError("not_connected", "Não há número de WhatsApp conectado");
  }
  if (credentials.status === "reconnect_required") {
    throw new SendError(
      "reconnect_required",
      "O token do WhatsApp expirou: religar o número em Configuração"
    );
  }

  /**
   * 003 — El destinatario, en el campo que Meta espera para cada forma.
   *
   * Un teléfono va en `to`; un BSUID va en `recipient` con
   * `recipient_type: "individual"`. Se mandaba el BSUID en `to` y Meta
   * respondía 131026, que en la bandeja se lee como si el número del cliente
   * no existiera.
   */
  const destinatario = destinatarioMeta(
    row.contact.phone ? normalizeRecipient(row.contact.phone) : null,
    row.contact.waUserId
  );
  const recipient = destinatario
    ? "to" in destinatario
      ? destinatario.to
      : destinatario.recipient
    : null;
  if (!destinatario || !recipient) {
    throw new SendError(
      "meta_error",
      "O contato não tem telefone ou identidade do WhatsApp utilizável"
    );
  }

  return { conversation: row.conversation, credentials, destinatario, recipient };
}

/**
 * 039 — El mensaje al que se responde citando, validado ANTES de enviar: de
 * esta conversación, con id en la plataforma y en un canal que cita. Si no,
 * no se envía: mandarlo sin la cita en silencio haría creer al operador que
 * el cliente verá a qué responde.
 */
async function resolverMensajeCitado(
  target: SendTarget,
  replyToMessageId: string | undefined
): Promise<CitaEncontrada | null> {
  if (!replyToMessageId) return null;
  const caps = capabilitiesFor(target.conversation.channel);
  if (!caps.quoteReplies) {
    throw new SendError(
      "reply_unavailable",
      `${caps.label} não permite responder citando uma mensagem`
    );
  }
  const rows = await getDb()
    .select({ message: schema.message, media: schema.mediaAsset })
    .from(schema.message)
    .leftJoin(
      schema.mediaAsset,
      eq(schema.message.mediaAssetId, schema.mediaAsset.id)
    )
    .where(
      and(
        eq(schema.message.organizationId, target.conversation.organizationId),
        eq(schema.message.conversationId, target.conversation.id),
        eq(schema.message.id, replyToMessageId)
      )
    )
    .limit(1);
  const row = rows[0];
  if (!row) {
    throw new SendError(
      "reply_unavailable",
      "A mensagem que você quer citar não é desta conversa"
    );
  }
  if (!row.message.waMessageId) {
    throw new SendError(
      "reply_unavailable",
      "Essa mensagem não chegou ao WhatsApp, então não pode ser citada"
    );
  }
  if (target.uazapi && !rawUazId(row.message.waMessageId)) {
    throw new SendError("reply_unavailable","O provedor anterior enviou esta mensagem. Envie sem citar.");
  }
  return row;
}

async function persistOutbound(input: {
  interactive?: UazInteractive;
  organizationId: string;
  conversationId: string;
  waMessageId: string | null;
  type: string;
  text: string | null;
  /**
   * 014: 'sent' existe porque no todos los canales confirman por webhook.
   * WhatsApp entra como 'pending' y avanza con los `statuses` de Meta;
   * Instagram no manda ese evento salvo que se suscriba aparte, asi que la
   * aceptacion de la plataforma ES la confirmacion. Sin esto el mensaje se
   * queda con el reloj puesto para siempre aunque ya se haya entregado.
   */
  status: "pending" | "sent" | "failed";
  error?: string | null;
  aiGenerated?: boolean;
  agentTrace?: import("@/lib/types").AgentTrace;
  origin: "ai" | "operator";
  voiceReplyKey?: string;
  mediaAssetId?: string | null;
  media?: typeof schema.mediaAsset.$inferSelect | null;
  /** 039: el mensaje citado, ya validado por `resolverMensajeCitado`. */
  cita?: CitaEncontrada | null;
}): Promise<string> {
  const db = getDb();
  const inserted = await db
    .insert(schema.message)
    .values({
      id: newId("message"),
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      waMessageId: input.waMessageId,
      direction: "out",
      type: input.type,
      text: input.text,
      interactivePreview: input.interactive ? interactivePreview(input.interactive) : null,
      status: input.status,
      error: input.error ?? null,
      aiVoiceReplyKey: input.voiceReplyKey,
      agentTrace:input.agentTrace,
      aiGenerated: input.aiGenerated ?? false,
      origin: input.origin,
      mediaAssetId: input.mediaAssetId ?? null,
      replyToWaMessageId: input.cita?.message.waMessageId ?? null,
    })
    .returning();
  const message = inserted[0]!;

  await db
    .update(schema.conversation)
    .set({ lastMessageAt: new Date(), updatedAt: new Date() })
    .where(eq(schema.conversation.id, input.conversationId));

  publish(input.organizationId, {
    type: "message.new",
    data: {
      conversationId: input.conversationId,
      message: serializeMessage(message, input.media ?? null, input.cita ?? null),
    },
  });

  if (input.waMessageId?.startsWith("uaz:")) await applyUazReceipt(input.organizationId,input.waMessageId);
  return message.id;
}

type ExpectedRecipient = {
  expectedUazInstance?: string;
  expectedMetaPhoneNumberId?: string;
  expectedPhone?: string;
};

function assertExpectedRecipient(target: SendTarget, input: ExpectedRecipient) {
  if (input.expectedMetaPhoneNumberId && target.credentials?.phoneNumberId !== input.expectedMetaPhoneNumberId)
    throw new SendError("not_connected", "A conexão oficial selecionada mudou.");
  if (input.expectedPhone && target.recipient !== input.expectedPhone)
    throw new SendError("not_connected", "O telefone do destinatário mudou. Confira o contato.");
  if (input.expectedUazInstance && target.uazapi?.instanceId !== input.expectedUazInstance)
    throw new SendError("not_connected", "A conexão do WhatsApp mudou.");
}

async function callWameSend(target: SendTarget, text: string) {
  const { id, channel } = target.wame!;
  const access = await getWameAccess(target.conversation.organizationId, id, channel);
  if (!access?.confirmed) throw new SendError("not_connected", "O canal WAME foi desativado.");
  const receipt = await sendWameText(access.key, channel, target.recipient, text);
  if (!receipt.ok) {
    const error = new SendError(receipt.uncertain ? "meta_unavailable" : "meta_error", receipt.uncertain
      ? "A WAME não confirmou o envio. Confira a conversa antes de tentar novamente."
      : "A WAME recusou o envio. Confira o canal e a instância.");
    error.deliveryUnconfirmed = receipt.uncertain;
    throw error;
  }
  return wameMessageId(id, channel, target.recipient, receipt.id);
}

/** Envia o texto pelo provedor vinculado à conversa. */
export async function sendText(input: ExpectedRecipient & {
  instagramButtons?: InstagramButtons;
  conversationId: string;
  organizationId: string;
  text: string;
  /** Versão interativa enviada pela Uazapi. O texto completo permanece no histórico e nos demais canais. */
  uazapiHistoryText?: string;
  groupMentions?: GroupMention[];
  uazapiButtons?: Extract<UazInteractive, { type: "buttons" }>;
  /** Apenas a rota Uazapi aceita estes botões. Outros canais recebem o texto completo. */
  meetingButtons?: Extract<UazInteractive, { type: "buttons" }>;
  aiGenerated?: boolean;
  automated?: boolean;
  signatureUserId?: string;
  beforeSend?: () => Promise<void>;
  voiceReplyKey?: string;
  agentTrace?: import("@/lib/types").AgentTrace;
  /** 039: id local del mensaje al que se responde citando. */
  replyToMessageId?: string;
}): Promise<SendResult> {
  const target = await prepareSend(
    input.conversationId,
    input.organizationId,
    Boolean(input.aiGenerated || input.automated)
  );
  if (input.voiceReplyKey && input.aiGenerated && (!target.conversation.aiEnabled || target.conversation.handoffAt))
    throw new VoiceReplyPaused("A IA está pausada nesta conversa.");
  assertExpectedRecipient(target, input);
  if (target.uazapi && input.meetingButtons) {
    input = {...input, uazapiButtons: input.meetingButtons, uazapiHistoryText: input.meetingButtons.text};
  }
  const { credentials } = target;
  const canal = target.conversation.channel;
  let manualText = input.text;
  if (input.signatureUserId && !input.aiGenerated) {
    const info = await signatureInfo(input.organizationId,input.signatureUserId,target.conversation.id);
    if (!info) throw new SendError("meta_error", "Confira o acesso do atendente antes de enviar.");
    const model = effectiveModel(info);
    const signature = signatureText(model,info.name,info.company,info.templates);
    if (model !== "off" && !signature) throw new SendError("meta_error", "Confira o nome do atendente no perfil antes de assinar a mensagem.");
    if (signature) manualText += "\n\n" + signature;
    if (!textFits(canal, manualText)) {
      throw new SendError("text_too_long", textLimitMessage(canal) + " O limite também conta a assinatura.");
    }
  }

  // 024: la IA escribe con formato de WhatsApp (y a veces Markdown). En un
  // canal que no lo dibuja se le quitan las marcas ANTES de medir, enviar y
  // guardar: lo que queda en el hilo es lo que el cliente leyó. Lo que escribe
  // una persona no se toca.
  const text =
    input.aiGenerated && capabilitiesFor(canal).textFormat === "plain"
      ? plainSocialText(input.text)
      : manualText;

  // 022: el límite de longitud es del canal. WhatsApp y TikTok lo declaran en
  // caracteres y se comprueba aquí, antes de llamar a nadie; Instagram y
  // Messenger (en bytes) lo siguen comprobando en su propio camino.
  if ((target.wame || capabilitiesFor(canal).maxTextChars !== null) && !textFits(canal, text)) {
    throw new SendError("text_too_long", textLimitMessage(canal));
  }

  // `let`: si Meta rechaza la cita (068), el mensaje sale y se guarda sin ella.
  if (target.wame && (input.replyToMessageId || input.groupMentions?.length || input.uazapiButtons || input.instagramButtons))
    throw new SendError("reply_unavailable", "Pela WAME, envie apenas texto, sem citações, menções ou botões.");
  let cita = await resolverMensajeCitado(target, input.replyToMessageId);

  const enviarPorWhatsapp = (conLaCita: boolean) =>
    callGraphSend(
      credentials!,
      conCita(
        {
          messaging_product: "whatsapp",
          ...target.destinatario,
          type: "text",
          text: { body: text },
        },
        conLaCita ? cita?.message.waMessageId : undefined
      )
    );

  /**
   * 068 — Meta a veces rechaza con 131009 («Parameter value is not valid») una
   * respuesta que cita, y el cliente se quedaba sin respuesta. Si lo rechazado
   * llevaba cita, se reintenta UNA vez como texto simple. Lo que queda en el
   * hilo es lo que el cliente recibió: sin la cita. En el log solo va la forma
   * del mensaje, nunca su texto.
   */
  const enviarPorWhatsappConRespaldo = async (): Promise<string> => {
    try {
      return await enviarPorWhatsapp(true);
    } catch (err) {
      if (!cita || !esRechazoDeParametro(err)) throw err;
      console.warn(
        `[envio] a Meta recusou com o código 131009 uma resposta que citava uma mensagem em ${input.conversationId} (cuerpo=${text.length} car.); se reintenta como texto simple`
      );
      cita = null;
      return enviarPorWhatsapp(false);
    }
  };

  const mentionPayload = groupMentionPayload(text, input.groupMentions ?? []);
  if (input.groupMentions?.length) {
    if (!target.uazapi || !isUazGroup(target.recipient) || input.uazapiButtons) {
      throw new SendError("invalid_group_mentions", "Escolha os participantes numa conversa de grupo do WhatsApp.");
    }
    const participants = await groupRoster(input.organizationId, target.uazapi, target.recipient);
    if (!participants || input.groupMentions.some(mention => !participants.some(person => person.id === mention.id))) {
      throw new SendError("invalid_group_mentions", "Não foi possível confirmar os participantes. Atualize a lista de menções.");
    }
    if (!textFits(canal, mentionPayload.text)) throw new SendError("text_too_long", textLimitMessage(canal));
  }

  const enviarPorUazapi = async () => {
    const replyid = rawUazId(cita?.message.waMessageId);
    if (input.uazapiButtons) {
      const { path, body } = interactivePayload(target.recipient, input.uazapiButtons);
      try {
        return await callUaz(target, path, { ...body, replyid });
      } catch (error) {
        // Uma recusa inequívoca permite o texto alternativo. Nunca repetir após timeout.
        if (!input.meetingButtons || !(error instanceof SendError && error.buttonRejected)) throw error;
        await input.beforeSend?.();
        if (input.aiGenerated) await checkSupervisor(input.organizationId,input.conversationId);
        input = {...input, uazapiButtons: undefined, uazapiHistoryText: undefined};
      }
    }
    return callUaz(target, "/send/text", { ...mentionPayload, replyid });
  };

  await input.beforeSend?.();
  if (input.aiGenerated) await checkSupervisor(input.organizationId,input.conversationId);

  const waMessageId = target.wame
    ? await callWameSend(target, text)
    : target.uazapi
    ? await enviarPorUazapi()
    : target.instagram
    ? await callInstagramSend(target, text, input.instagramButtons)
    : target.messenger
      ? await callMessengerSend(target, text)
      : target.tiktok
        ? await callTiktokSend(target, text)
        : await enviarPorWhatsappConRespaldo();

  const messageId = await persistOutbound({
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    waMessageId,
    type: "text",
    text: target.uazapi ? input.uazapiHistoryText ?? text : text,
    interactive: target.uazapi ? input.uazapiButtons : undefined,
    // Un canal sin acuses de entrega confirma al aceptar; uno con acuses
    // avanza despues por webhook. Sin esta distincion el mensaje se queda
    // con el reloj puesto para siempre.
    status: !target.uazapi && capabilitiesFor(target.conversation.channel).deliveryReceipts
      ? "pending"
      : "sent",
    agentTrace:input.agentTrace,
    voiceReplyKey: input.voiceReplyKey,
    aiGenerated: input.aiGenerated,
    origin: input.aiGenerated ? "ai" : "operator",
    cita,
  });

  return { messageId };
}

/**
 * 008 — Envía un adjunto de archivo (imagen/video/audio/documento).
 * El archivo queda ANTES en el volumen local (fuente durable de la preview);
 * si Graph falla tras eso, el mensaje se persiste `failed` (visible en el
 * hilo, nunca se pierde en silencio) y el SendError lleva `messageId`.
 */
export async function sendMediaMessage(input: ExpectedRecipient & {
  conversationId: string;
  organizationId: string;
  file: { data: Buffer; mimeType: string; fileName?: string };
  caption?: string;
  /** 039: id local del mensaje al que se responde citando. */
  replyToMessageId?: string;
  /** 044: grabado en el compositor; sale como nota de voz si es Ogg/Opus. */
  voz?: boolean;
  ai?: { spokenText: string; trace?: import("@/lib/types").AgentTrace; voiceReplyKey?: string; sendWritten: boolean };
}): Promise<SendResult> {
  // 044: un WebM grabado se pasa a Ogg antes de validar (WhatsApp no acepta WebM).
  const audio = input.file.mimeType.startsWith("audio/")
    ? prepararAudioSaliente(input.file, input.voz === true)
    : { file: input.file, voice: false };
  const file = audio.file;
  // Validación previa (FR-007): tipo y tamaño antes de tocar disco o red.
  const kind = validateOutgoing(file.mimeType, file.data.byteLength);

  const target = await prepareSend(input.conversationId, input.organizationId, !!input.ai);
  assertExpectedRecipient(target, input);
  if (target.wame) throw new SendError("upload_failed", "Envie apenas mensagens de texto pela WAME.");
  if (input.ai && (!target.conversation.aiEnabled || target.conversation.handoffAt))
    throw new VoiceReplyPaused("A IA está pausada nesta conversa.");
  const { credentials } = target;
  if (target.uazapi && file.data.byteLength > 16*1024*1024) throw new SendError("upload_failed","O limite por arquivo via Uazapi é de 16 MB.");
  const sendCaps = capabilitiesFor(target.conversation.channel);
  if (!sendCaps.outboundMedia) {
    throw new SendError(
      "meta_error",
      `Ainda não é possível enviar anexos pelo ${sendCaps.label}. Envie o texto`
    );
  }
  const ai = input.ai;
  const persistedVoice = ai ? {
    aiGenerated: true, origin: "ai" as const, voiceReplyKey: ai.voiceReplyKey, agentTrace: ai.trace, text: ai.spokenText,
  } : { origin: "operator" as const, text: null };
  const cita = await resolverMensajeCitado(target, input.replyToMessageId);

  const db = getDb();
  const assetId = newId("mediaAsset");
  const storagePath = await saveMediaFile(
    input.organizationId,
    assetId,
    file.data,
    file.mimeType
  );
  const assetRows = await db
    .insert(schema.mediaAsset)
    .values({
      id: assetId,
      organizationId: input.organizationId,
      kind,
      mimeType: file.mimeType,
      fileName: file.fileName ?? null,
      fileSize: file.data.byteLength,
      caption: ai?.spokenText ?? input.caption ?? null,
      payload: ai || target.uazapi ? {
        ...(ai ? { sendWritten: ai.sendWritten } : {}),
        ...(target.uazapi ? { uazAccount: target.uazapi.accountKey ?? PRIMARY_UAZ } : {}),
      } : null,
      storagePath,
      fetchStatus: "available",
    })
    .returning();
  const asset = assetRows[0]!;

  if (target.uazapi) {
    if (ai) await checkSupervisor(input.organizationId, input.conversationId);
    const org = input.organizationId;
    const key = target.uazapi.accountKey ?? PRIMARY_UAZ;
    const messageId = await persistOutbound({
      organizationId: org, conversationId: input.conversationId, waMessageId: null,
      type: kind, ...persistedVoice, status: "pending", mediaAssetId: assetId, media: asset, cita,
    });
    try {
      const providerId = await callUaz(target, "/send/media", {
        type: audio.voice ? "ptt" : kind, file: file.data.toString("base64"), mimetype: file.mimeType,
        docName: file.fileName, text: input.caption, replyid: rawUazId(cita?.message.waMessageId),
        track_source: TRACK_SOURCE, track_id: messageId,
      });
      await bindMedia(org, key, messageId, providerId, "sent");
    } catch (cause) {
      const error = cause instanceof SendError ? cause : new SendError("meta_unavailable", "Envio sem confirmação.");
      const uncertain = !error.providerRejectionStatus;
      if (uncertain) {
        // Consultar o envio original, nunca disparar outra vez.
        await recoverMedia(org, target.uazapi, messageId).catch(() => undefined);
      }
      const status = await markMediaIssue(org, messageId, uncertain, error.message);
      if (status === "sent" || status === "delivered" || status === "read") return { messageId };
      error.messageId = messageId;
      error.deliveryUnconfirmed = status === "pending";
      throw error;
    }
    return { messageId };
  }

  try {
    const sendMetaMedia = async () => {
      const waMediaId = await uploadGraphMedia(credentials!, file);
      await db
        .update(schema.mediaAsset)
        .set({ waMediaId, updatedAt: new Date() })
        .where(eq(schema.mediaAsset.id, assetId));

      const mediaPayload: Record<string, unknown> = { id: waMediaId };
      if (input.caption && kind !== "audio") mediaPayload.caption = input.caption;
      if (kind === "audio" && audio.voice) mediaPayload.voice = true;
      if (kind === "document" && file.fileName) {
        mediaPayload.filename = file.fileName;
      }
      if (ai) await checkSupervisor(input.organizationId,input.conversationId);
      return callGraphSend(
        credentials!,
        conCita(
          {
            messaging_product: "whatsapp",
            ...target.destinatario,
            type: kind,
            [kind]: mediaPayload,
          },
          cita?.message.waMessageId
        )
      );
    };
    const waMessageId = await sendMetaMedia();

    const messageId = await persistOutbound({
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      waMessageId,
      type: kind,
      ...persistedVoice,
      status: "pending",
      mediaAssetId: assetId,
      media: asset,
      cita,
    });
    return { messageId };
  } catch (err) {
    let sendErr: SendError;
    if (err instanceof SendError) {
      sendErr = err;
    } else if (err instanceof MetaApiError && err.isAuthError) {
      // Mismo criterio que el texto: SOLO 401/código 190 (fix 2026-08-04).
      await markReconnectRequired(input.organizationId);
      sendErr = new SendError(
        "reconnect_required",
        "O token do WhatsApp expirou: religar o número em Configuração"
      );
    } else {
      sendErr = new SendError(
        "upload_failed",
        "Não foi possível subir o anexo ao WhatsApp"
      );
    }
    sendErr.messageId = await persistOutbound({
      organizationId: input.organizationId,
      conversationId: input.conversationId,
      waMessageId: null,
      type: kind,
      ...persistedVoice,
      status: "failed",
      error: sendErr.message,
      mediaAssetId: assetId,
      media: asset,
      cita,
    });
    throw sendErr;
  }
}

export type LocationInput = {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
};

export type ContactInput = { name: string; phone: string };

/** 008 — Envía una ubicación o contactos (payload estructurado, sin archivo). */
export async function sendStructured(
  input: {
    conversationId: string;
    organizationId: string;
    /** 039: id local del mensaje al que se responde citando. */
    replyToMessageId?: string;
  } & (
    | { kind: "location"; location: LocationInput }
    | { kind: "contacts"; contacts: ContactInput[] }
  )
): Promise<SendResult> {
  const target = await prepareSend(
    input.conversationId,
    input.organizationId
  );
  // Ubicaciones y contactos son mensajes de WhatsApp: en los demás canales no
  // hay credenciales de WhatsApp que usar y Graph los rechazaría.
  if (!target.credentials && !target.uazapi) {
    throw new SendError(
      "meta_error",
      "Este canal não aceita localizações nem contatos. Envie o texto"
    );
  }
  const cita = await resolverMensajeCitado(target, input.replyToMessageId);

  const payload =
    input.kind === "location"
      ? { type: "location", location: input.location }
      : {
          type: "contacts",
          contacts: input.contacts.map((c) => ({
            name: { formatted_name: c.name, first_name: c.name },
            phones: [{ phone: c.phone, type: "CELL" }],
          })),
        };

  if (target.uazapi && input.kind==="contacts" && input.contacts.length!==1)
    throw new SendError("meta_error","A Uazapi envia um cartão de contato por mensagem.");
  const waMessageId = target.uazapi ?
    await callUaz(target,input.kind==="location"?"/send/location":"/send/contact", {
      ...(input.kind==="location"?input.location:{fullName:input.contacts[0]!.name,phoneNumber:input.contacts[0]!.phone}),
      replyid:rawUazId(cita?.message.waMessageId),
    }) : await callGraphSend(
    target.credentials!,
    conCita(
      {
        messaging_product: "whatsapp",
        ...target.destinatario,
        ...payload,
      },
      cita?.message.waMessageId
    )
  );

  const db = getDb();
  const assetRows = await db
    .insert(schema.mediaAsset)
    .values({
      id: newId("mediaAsset"),
      organizationId: input.organizationId,
      kind: input.kind,
      payload: input.kind === "location" ? input.location : input.contacts,
      fetchStatus: "available",
    })
    .returning();
  const asset = assetRows[0]!;

  const messageId = await persistOutbound({
    organizationId: input.organizationId,
    conversationId: input.conversationId,
    waMessageId,
    type: input.kind,
    text: null,
    status: "pending",
    origin: "operator",
    mediaAssetId: asset.id,
    media: asset,
    cita,
  });
  return { messageId };
}

/** 068 — Meta rechazó un parámetro del mensaje (131009), no la conexión ni el destino. */
export const META_PARAMETRO_INVALIDO = 131009;

function esRechazoDeParametro(err: unknown): boolean {
  return err instanceof SendError && err.metaCode === META_PARAMETRO_INVALIDO;
}

/** Llama a Graph /messages y traduce errores de Meta a SendError. */
export async function callGraphSend(
  credentials: Credentials,
  payload: unknown
): Promise<string> {
  try {
    const res = await graphRequest<{ messages?: { id: string }[] }>(
      `${credentials.phoneNumberId}/messages`,
      { method: "POST", token: credentials.token, body: payload }
    );
    const id = res.messages?.[0]?.id;
    if (!id) throw new SendError("meta_error", "A Meta não retornou o ID da mensagem");
    return id;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markReconnectRequired(credentials.organizationId);
        const failure = new SendError("reconnect_required", "O token do WhatsApp expirou. Reconecte o número em Configurações.");
        if (err.status >= 400 && err.status < 500) failure.providerRejectionStatus = err.status;
        throw failure;
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError("meta_unavailable", "A Meta está indisponível no momento", {
          metaCode: err.code,
        });
      }
      const failure = new SendError("meta_error", err.message, { metaCode: err.code });
      if (err.status >= 400 && err.status < 500 && err.status !== 408) failure.providerRejectionStatus = err.status;
      throw failure;
    }
    throw err;
  }
}


/**
 * 014 — Envío por el canal de Instagram. Traduce los fallos al mismo
 * vocabulario de SendError que ya usa WhatsApp, para que la bandeja no tenga
 * que aprender un idioma por plataforma.
 */
async function callInstagramSend(
  target: SendTarget,
  text: string,
  buttons?: InstagramButtons,
  attachment?: import("@/server/instagram/send").InstagramAttachment
): Promise<string> {
  const creds = target.instagram!;

  const caps = capabilitiesFor("instagram");
  if (!attachment && !textFits("instagram", text)) {
    throw new SendError(
      "meta_error",
      `${caps.label} não aceita mensagens maiores que ${caps.maxTextBytes} bytes. Encurte o texto`
    );
  }

  // Instagram no tiene plantillas: fuera de la ventana de 24 h la única vía
  // es la etiqueta de agente humano (hasta 7 días). 024: quién puede usarla
  // lo decidió ya el pre-vuelo.
  const humanAgentTag = target.humanAgentTag ?? false;

  try {
    const res = await sendInstagramText({
      credentials: creds,
      recipient: target.recipient,
      threadRef: target.conversation.channelThreadRef,
      text,
      ...(buttons?.length ? { buttons } : {}),
      ...(attachment ? {attachment} : {}),
      humanAgentTag,
    });
    return res.platformMessageId;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markInstagramReconnectRequired(creds.organizationId);
        throw new SendError(
          "reconnect_required",
          "O token do Instagram expirou ou foi revogado: religa a conta"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError(
          "meta_unavailable",
          "O Instagram está indisponível no momento. Tente novamente"
        );
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}

/**
 * 017 — Envío por el canal de Messenger. Mismo vocabulario de SendError que
 * WhatsApp e Instagram: la bandeja no aprende un idioma por plataforma.
 */
async function callMessengerSend(
  target: SendTarget,
  text: string
): Promise<string> {
  const creds = target.messenger!;

  const caps = capabilitiesFor("messenger");
  if (!textFits("messenger", text)) {
    throw new SendError(
      "meta_error",
      `${caps.label} não aceita mensagens maiores que ${caps.maxTextBytes} bytes. Encurte o texto`
    );
  }

  // Messenger no tiene plantillas: fuera de la ventana de 24 h la única vía
  // es la etiqueta de agente humano (hasta 7 días). 024: quién puede usarla
  // lo decidió ya el pre-vuelo.
  const humanAgentTag = target.humanAgentTag ?? false;

  try {
    const res = await sendMessengerText({
      credentials: creds,
      recipient: target.recipient,
      // Zernio responde dentro de SU conversación, no al PSID: sin esta
      // referencia el envío no tiene a dónde ir.
      threadRef: target.conversation.channelThreadRef,
      text,
      humanAgentTag,
    });
    return res.platformMessageId;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markMessengerReconnectRequired(creds.organizationId);
        throw new SendError(
          "reconnect_required",
          "O token da página expirou ou foi revogado: religa Messenger"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError(
          "meta_unavailable",
          "O Messenger está indisponível no momento. Tente novamente"
        );
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}

/**
 * 022 — Envío por el canal de TikTok. Mismo vocabulario de SendError que los
 * demás canales. La ventana y el tope ya se comprobaron en `prepareSend`.
 */
async function callTiktokSend(target: SendTarget, text: string): Promise<string> {
  const creds = target.tiktok!;

  try {
    const res = await sendTiktokText({
      credentials: creds,
      // Zernio responde dentro de SU conversación: sin esta referencia el
      // envío no tiene a dónde ir.
      threadRef: target.conversation.channelThreadRef,
      text,
    });
    return res.platformMessageId;
  } catch (err) {
    if (err instanceof MetaApiError) {
      if (err.isAuthError) {
        await markTiktokReconnectRequired(creds.organizationId);
        throw new SendError(
          "reconnect_required",
          "A chave de Zernio expiró ou foi revogada: religar TikTok"
        );
      }
      if (err.status === 0 || err.status >= 500) {
        throw new SendError(
          "meta_unavailable",
          "O TikTok está indisponível no momento. Tente novamente"
        );
      }
      throw new SendError("meta_error", err.message);
    }
    throw err;
  }
}

async function callUaz(target:SendTarget,path:string,payload:object) {
  try {
    return await uazSend(target.uazapi!,messageScope(target.conversation.organizationId, target.uazapi!.accountKey ?? PRIMARY_UAZ),path,{number:target.recipient,...payload});
  } catch(err) {
    if (!(err instanceof UazapiError)) throw err;
    const code = [401,403].includes(err.status) ? "reconnect_required" : err.status>=500 || err.status===429 ? "meta_unavailable":"meta_error";
    const error = new SendError(code,err.message);
    if (err.status >= 400 && err.status < 500 && err.status !== 408) error.providerRejectionStatus = err.status;
    error.buttonRejected = path === "/send/menu" && [400,404,405,415,422].includes(err.status);
    throw error;
  }
}
export async function sendUazInteractive(organizationId:string, conversationId:string, data:UazInteractive, expectedInstance?:string, expectedPhone?:string) {
  const target=await prepareSend(conversationId,organizationId);
  if (!target.uazapi || (expectedInstance && target.uazapi.instanceId!==expectedInstance)) throw new SendError("not_connected","Esta conversa não está conectada pela Uazapi.");
  assertExpectedRecipient(target, { expectedPhone });
  const {path,body}=interactivePayload(target.recipient,data);
  const waMessageId=await callUaz(target,path,body);
  const summary = data.type==="buttons" ? data.buttons.map(b=>b.text).join(" · ")
    : data.cards.map((card,i)=>`${i+1}. ${card.text} (${card.buttons.map(b=>b.text).join(" · ")})`).join("\n");
  const messageId=await persistOutbound({organizationId,conversationId,waMessageId,type:"text",
    interactive:data,text:`${data.text}\n${summary}`,status:"sent",origin:"operator"});
  return {messageId};
}

export async function sendFeedbackList(organizationId: string, conversationId: string, id: string, text: string) {
  const target = await prepareSend(conversationId, organizationId);
  if (target.conversation.channel !== "whatsapp") throw new SendError("not_connected", "A lista está disponível no WhatsApp.");
  if (!isWindowOpen(target.conversation.lastInboundAt))
    throw new SendError("window_closed", "A janela de atendimento do WhatsApp expirou.");
  if (target.wame) return sendText({ organizationId, conversationId, text, automated: true });
  const options = feedbackOptions(id);
  const displayText = `${text}\n\n${options.map(option => option.title).join(" · ")}`;
  let waMessageId: string;
  let recordedText = displayText;
  if (target.uazapi) {
    try {
      waMessageId = await callUaz(target, "/send/menu", {
        text, type: "list", listButton: "Selecionar nota",
        choices: ["[Avalie o atendimento]", ...options.map(option => `${option.title}|${option.id}`)],
      });
    } catch (error) {
      if (!(error instanceof SendError) || !error.buttonRejected) throw error;
      waMessageId = await callUaz(target, "/send/text", { text });
      recordedText = text;
    }
  } else {
    waMessageId = await callGraphSend(target.credentials!, {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      ...target.destinatario,
      type: "interactive",
      interactive: {
        type: "list",
        body: { text },
        action: { button: "Selecionar nota", sections: [{ title: "Avalie o atendimento", rows: options }] },
      },
    });
  }
  await persistOutbound({ organizationId, conversationId, waMessageId, type: "feedback_invite",
    text: recordedText, status: target.uazapi ? "sent" : "pending", origin: "operator" });
}

export async function sendUazPoll(organizationId: string, conversationId: string, expectedInstance: string,
  question: string, choices: string[], multiple: boolean) {
  const target = await prepareSend(conversationId, organizationId);
  if (!target.uazapi || target.uazapi.instanceId !== expectedInstance)
    throw new SendError("not_connected", "A conexão da campanha mudou.");
  const waMessageId = await callUaz(target, "/send/menu", {
    type: "poll", text: question, choices, selectableCount: multiple ? choices.length : 1,
  });
  const text = [`Enquete · ${question}`, ...choices.map((choice) => `• ${choice}`)].join("\n");
  const messageId = await persistOutbound({ organizationId, conversationId, waMessageId, type: "text", text, status: "sent", origin: "operator" });
  return { messageId };
}

export async function sendUazCampaignMedia(organizationId: string, conversationId: string, expectedInstance: string,
  asset: typeof schema.mediaAsset.$inferSelect, caption: string) {
  const target = await prepareSend(conversationId, organizationId);
  if (!target.uazapi || target.uazapi.instanceId !== expectedInstance)
    throw new SendError("not_connected", "A conexão da campanha mudou.");
  if (asset.organizationId !== organizationId || !(asset.kind === "image" || asset.kind === "document" || (asset.kind === "audio" && asset.mimeType === "audio/ogg")))
    throw new SendError("upload_failed", "Arquivo indisponível para a campanha.");
  const file = await readMediaFile(organizationId, asset.id);
  const waMessageId = await callUaz(target, "/send/media", {
    type: asset.kind === "audio" ? "ptt" : asset.kind, file: file.toString("base64"), mimetype: asset.mimeType,
    docName: asset.fileName, text: caption || undefined,
  });
  // O anexo é compartilhado pela campanha. Cada mensagem guarda sua própria legenda.
  const messageId = await persistOutbound({ organizationId, conversationId, waMessageId,
    type: asset.kind, text: caption || null, status: "sent", origin: "operator", mediaAssetId: asset.id, media: asset });
  return { messageId };
}

export async function sendInstagramAsset(org:string,conversationId:string,asset:typeof schema.mediaAsset.$inferSelect,url:string) {
  if(asset.organizationId!==org || process.env.WORDPANE_LOCAL_SIMULATOR==="1")throw Error("Envio não permitido.");
  const target=await prepareSend(conversationId,org,true);
  if(!target.instagram||target.humanAgentTag)throw Error("Direct indisponível.");
  const type=asset.kind==="document"?"file":asset.kind;
  if(type!=="image"&&type!=="audio"&&type!=="video"&&type!=="file")throw Error("Arquivo incompatível.");
  const waMessageId=await callInstagramSend(target,"",undefined,{type,url});
  await persistOutbound({organizationId:org,conversationId,waMessageId,type:asset.kind,text:null,status:"sent",origin:"operator",mediaAssetId:asset.id,media:asset});
}
