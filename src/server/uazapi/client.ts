import { z } from "zod";

export type UazapiAccess = { baseUrl: string; token: string; instanceId?: string; accountKey?: string };
export class UazapiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function uazapiOrigin(input: string): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new UazapiError(422, "URL de servidor inválida.");
  }
  const allowed = (process.env.UAZAPI_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !(
      /^([a-z0-9-]+\.)+uazapi\.com$/i.test(url.hostname) ||
      allowed.includes(url.hostname)
    )
  ) {
    throw new UazapiError(
      422,
      "Informe a origem HTTPS da Uazapi. Domínios próprios precisam estar em UAZAPI_ALLOWED_HOSTS.",
    );
  }
  return url.origin;
}

export async function uazRequest(
  access: UazapiAccess,
  path: string,
  body?: object,
  maxBytes = 1024 * 1024,
  timeoutMs = 25000,
): Promise<unknown> {
  const url = uazapiOrigin(access.baseUrl) + path;
  try {
    const response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      redirect: "error",
      cache: "no-store",
      headers: { token: access.token, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      await response.body?.cancel();
      const status = response.status;
      throw new UazapiError(
        status,
        status === 401 || status === 403
          ? "Token de instância Uazapi recusado."
          : status === 429
            ? "A Uazapi atingiu o limite de uso. Aguarde antes de tentar novamente."
            : `A Uazapi recusou a operação (HTTP ${status}).`,
      );
    }
    const reader = response.body?.getReader();
    if (!reader)
      throw new UazapiError(502, "A Uazapi devolveu uma resposta vazia.");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel();
        throw new UazapiError(413, "Resposta da Uazapi acima do limite.");
      }
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (err) {
    if (err instanceof UazapiError) throw err;
    throw new UazapiError(
      502,
      "A Uazapi não confirmou a operação. Consulte a instância antes de repetir um envio.",
    );
  }
}

const instanceSchema = z.object({
  instance: z.object({
    id: z.string().min(1),
    name: z.string().optional(),
    status: z.string().optional(),
    qrcode: z.string().optional(),
  }),
  status: z.object({ connected: z.boolean().optional() }).optional(),
});
export async function uazInstance(access: UazapiAccess, pair = false) {
  const parsed = instanceSchema.safeParse(
    await uazRequest(
      access,
      pair ? "/instance/connect" : "/instance/status",
      pair ? {} : undefined,
    ),
  );
  if (!parsed.success)
    throw new UazapiError(
      502,
      "A Uazapi não informou a identidade da instância.",
    );
  const { instance, status } = parsed.data;
  const qr = instance.qrcode?.replace(/^data:image\/png;base64,/, "");
  return {
    id: instance.id,
    name: instance.name ?? instance.id,
    connected: status?.connected ?? instance.status === "connected",
    qr:
      qr && qr.length < 350000 && /^[A-Za-z0-9+/=]+$/.test(qr)
        ? "data:image/png;base64," + qr
        : null,
  };
}

export function rawUazId(id: string | null | undefined): string | undefined {
  return id?.startsWith("uaz:") ? id.split(":").slice(2).join(":") : undefined;
}
export function scopedUazId(org: string, id: string) {
  return `uaz:${org}:${id}`;
}

export async function uazSend(
  access: UazapiAccess,
  org: string,
  path: string,
  payload: object,
) {
  // Anexos incluem o upload em base64 e o processamento pelo provedor.
  const media = path === "/send/media";
  const response = await uazRequest(access, path, payload, undefined, media ? 90000 : undefined);
  const parsed = z.object({ messageid: z.string().trim().min(1).optional(), status: z.string().optional() }).safeParse(response);
  if (parsed.success && ["failed", "canceled"].includes(parsed.data.status?.toLowerCase() ?? ""))
    throw new UazapiError(422, "A Uazapi informou que a mensagem falhou.");
  if (!parsed.success || !parsed.data.messageid)
    throw new UazapiError(
      502,
      "A resposta não confirmou o ID da mensagem. Confira a conversa antes de repetir.",
    );
  return scopedUazId(org, parsed.data.messageid);
}

export async function uazDownload(
  access: UazapiAccess,
  id: string,
  limit: number,
) {
  const raw = await uazRequest(
    access,
    "/message/download",
    { id, return_base64: true, return_link: false, generate_mp3: false },
    Math.ceil(limit / 3) * 4 + 4096,
  );
  const result = z
    .object({ base64Data: z.string().min(1), mimetype: z.string().optional() })
    .safeParse(raw);
  if (!result.success)
    throw new UazapiError(502, "A Uazapi não devolveu o arquivo.");
  const data = Buffer.from(
    result.data.base64Data.replace(/^data:[^,]+,/, ""),
    "base64",
  );
  if (!data.byteLength || data.byteLength > limit)
    throw new UazapiError(413, "Tamanho de mídia inválido.");
  return {
    data,
    mimeType: result.data.mimetype ?? null,
    fileSize: data.byteLength,
  };
}
