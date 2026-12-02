import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { mediaDirStatus } from "@/server/media-dir";
import { leerConfigDespacho } from "@/server/brains/config";
import { iniciarWorker, tanda } from "@/server/dispatch/worker";
import { iniciarRedDeSeguridad } from "@/server/dispatch/red-de-seguridad";
import { cifrarSecretosEnClaro } from "@/server/zernio/secreto-guardado";
import { barrido, iniciarBarrido } from "@/server/webhooks/worker";

/**
 * 008 — Aviso al arranque si MEDIA_DIR no es escribible. Sin esto, el primer
 * síntoma era un 500 al subir el logo o el icono, o adjuntos entrantes "no
 * disponibles" (se reintentan al abrirlos, pero solo mientras Meta los
 * conserve), con el EACCES enterrado en el log de un request. Se prueba
 * escribiendo de verdad (lo mismo que hará saveMediaFile) y nunca tumba el
 * arranque: el resto del CRM funciona sin adjuntos.
 *
 * El sondeo vive en `server/media-dir.ts` y es el mismo que `/api/health`
 * expone como `mediaWritable` (#82): este resultado queda cacheado y el
 * healthcheck lo reutiliza en vez de volver a escribir.
 */
export async function checkMediaDir(): Promise<void> {
  const media = await mediaDirStatus();
  // Sin entorno válido no hay nada que sondear: lo reporta, con detalle, el
  // primer getEnv() de la app.
  if (!media || media.writable) return;
  if (media.store === "bucket") {
    // 037 — Sin decir el endpoint completo ni las llaves: solo el host.
    console.error(
      `[boot] MEDIA_STORE=bucket, mas o bucket${media.dir ? ` (${media.dir})` : ""} no acepta escrituras (${media.code}): os anexos, o logotipo e o ícone serão armazenados em disco por enquanto. ` +
        "Confira MEDIA_BUCKET_ENDPOINT, MEDIA_BUCKET_NAME, MEDIA_BUCKET_KEY_ID e MEDIA_BUCKET_SECRET e verifique se o bucket existe."
    );
    return;
  }
  console.error(
    `[boot] MEDIA_DIR=${media.dir} não permite gravação (${media.code}): não será possível salvar anexos recebidos, logotipo ou ícone. ` +
      "No Docker, monte um volume persistente em /data e inicie o contêiner como root. " +
      "O ponto de entrada ajusta as permissões do volume. Fora do Docker, defina MEDIA_DIR como um diretório que permita gravação."
  );
}

/**
 * Limpieza al arranque (FR-034): corridas del Laboratorio que quedaron
 * "running" tras un reinicio → fallidas. Solo corre en el runtime Node.
 */
export async function cleanupOrphanRuns(): Promise<void> {
  try {
    const db = getDb();
    const updated = await db
      .update(schema.agentTestRun)
      .set({
        status: "failed",
        error: "Interrompida após a reinicialização do servidor",
        finishedAt: new Date(),
      })
      .where(eq(schema.agentTestRun.status, "running"))
      .returning({ id: schema.agentTestRun.id });
    if (updated.length > 0) {
      console.log(
        `[boot] ${updated.length} execução(ões) interrompida(s) do Laboratório marcada(s) como falha`
      );
    }
  } catch (err) {
    // La BD puede no estar lista aún (migraciones corren antes del server).
    console.error("[boot] limpieza de corridas huérfanas falló:", err);
  }
}

/**
 * 030 — Cifra los secretos de firma de Zernio que una versión anterior guardó
 * en claro. Va aquí y no en `migrate.mjs` porque cifrar necesita la
 * `ENCRYPTION_KEY` validada y el mismo `encryptSecret` que el token, y porque
 * así corre también con `next dev` (spec 030, D3). Nunca tumba el arranque:
 * mientras una fila no esté cifrada, su secreto se sigue leyendo (D5).
 */
export async function encryptLegacySecrets(): Promise<void> {
  try {
    const cifrados = await cifrarSecretosEnClaro();
    if (cifrados > 0) {
      console.log(`[boot] ${cifrados} secreto(s) de firma de Zernio cifrado(s) en reposo`);
    }
  } catch (err) {
    console.error(
      "[boot] não foi possível criptografar os segredos de assinatura do Zernio. Nova tentativa na próxima inicialização:",
      err instanceof Error ? err.message : "error desconocido"
    );
  }
}

/**
 * 021 — Reanuda el despacho al arrancar. Sin esto, un turno que quedó
 * pendiente o a medio reintentar cuando el contenedor se reinició esperaría a
 * que llegara OTRO mensaje para que alguien encendiera el worker.
 *
 * Solo con el despacho activo: una instancia sin cerebro no barre nada. Y lo
 * mal configurado se dice aquí una vez, además de en la tarjeta «Quién
 * responde»: es el log que alguien mira cuando el agente no contesta.
 */
export function resumeDispatch(): void {
  const config = leerConfigDespacho();
  if (config.active) {
    iniciarWorker();
    // 075: lo que el cerebro recibió y nunca contestó se relanza, y al final
    // pasa a una persona.
    iniciarRedDeSeguridad();
    void tanda();
    console.log(`[boot] envio ao agente ativo → ${config.host}`);
    return;
  }
  if (config.problem === "url") {
    console.error(
      "[boot] BRAIN_DISPATCH_URL deve ser uma URL HTTP ou HTTPS válida, sem usuário ou senha. O envio ao agente está desativado."
    );
  } else if (config.problem === "sin_llave") {
    console.error(
      "[boot] BRAIN_DISPATCH_URL está definida. Configure BOT_API_KEY com pelo menos 16 caracteres para ativar o envio ao agente."
    );
  }
}

/**
 * 047 — Arranca el barrido de los eventos de webhook. Siempre: la ingesta es
 * del núcleo. La primera pasada retoma lo que el reinicio dejó a medias (un
 * evento en proceso cuya reserva venció, o uno pendiente de reintento).
 */
export function resumeWebhooks(): void {
  iniciarBarrido();
  void barrido();
}
