import { request } from "node:https";
import { resolve4 } from "node:dns/promises";
import { isIP } from "node:net";
import { z } from "zod";
export class FenceError extends Error {
  constructor(
    message: string,
    readonly status = 422
  ) {
    super(message);
  }
}
export function portalUrl(value: string) {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    throw new FenceError("Informe a URL da área de clientes.");
  }
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    u.search ||
    u.hash ||
    isIP(u.hostname) ||
    !u.hostname.includes(".") ||
    !/^\/[\w/-]*$/.test(u.pathname)
  )
    throw new FenceError("Use a URL HTTPS pública da área de clientes.");
  return u.href.replace(/\/+$/, "");
}
export function publicAddress(ip: string) {
  const [a = 0, b = 0, c = 0] = ip.split(".").map(Number);
  return (
    isIP(ip) === 4 &&
    a > 0 &&
    a < 224 &&
    a !== 10 &&
    a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(
      a === 192 &&
      (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))
    ) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113)
  );
}
export type Access = { baseUrl: string; key: string };
type GuestMethod =
  | "product/get_list"
  | "currency/get"
  | "support/kb_article_get_list"
  | "support/kb_article_get";
type Method =
  | "profile/get"
  | "client/get_list"
  | "client/get"
  | "invoice/get"
  | "invoice/get_list"
  | "support/ticket_create" | "order/quote" | "order/create_many"
  | "order/get_list"
  | "support/ticket_get_list";
export async function call(
  access: Access,
  method: Method,
  data: Record<string, unknown>
) {
  return transport(access, "admin/" + method, data);
}
export async function guest(
  baseUrl: string,
  method: GuestMethod,
  data: Record<string, unknown>
) {
  return transport({ baseUrl, key: "" }, "guest/" + method, data);
}
async function transport(
  access: Access,
  route: string,
  data: Record<string, unknown>
) {
  const url = new URL(portalUrl(access.baseUrl) + "/api/" + route);
  const [ip] = await resolve4(url.hostname).catch(() => []);
  if (!ip || !publicAddress(ip))
    throw new FenceError(
      "Não foi possível resolver um endereço público para o ClientFence.",
      502
    );
  const result = await new Promise<unknown>((resolve, reject) => {
    const req = request(
      {
        hostname: ip,
        servername: url.hostname,
        agent: false,
        path: url.pathname,
        method: "POST",
        signal: AbortSignal.timeout(10000),
        headers: {
          Host: url.host,
          "Content-Type": "application/json",
          ...(access.key
            ? {
                Authorization:
                  "Basic " +
                  Buffer.from("admin:" + access.key).toString("base64"),
              }
            : {}),
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > 4194304) {
            req.destroy(new Error("size"));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          const code = res.statusCode ?? 500;
          if (code !== 200)
            return reject(
              new FenceError(
                code === 401
                  ? "O ClientFence recusou a chave."
                  : code === 403
                    ? "O usuário da integração não tem permissão para esta consulta."
                    : "O ClientFence não respondeu à consulta.",
                502
              )
            );
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString()));
          } catch {
            reject(
              new FenceError(
                "O ClientFence retornou uma resposta inválida.",
                502
              )
            );
          }
        });
      }
    );
    req.on("error", () =>
      reject(new FenceError("Falha na conexão HTTPS com o ClientFence.", 502))
    );
    req.end(JSON.stringify(data));
  });
  const parsed = z
    .object({ result: z.unknown(), error: z.unknown().nullish() })
    .safeParse(result);
  if (!parsed.success || parsed.data.error || parsed.data.result == null)
    throw new FenceError(
      "O ClientFence recusou a consulta. Confira a chave e as permissões da equipe.",
      502
    );
  return parsed.data.result;
}
export const row = z.record(z.string(), z.unknown());
export const list = z.object({
  list: z.array(row),
  pages: z.coerce.number().int().nonnegative(),
});
export type Row = z.infer<typeof row>;
export function str(v: unknown) {
  return typeof v === "string" || typeof v === "number" ? String(v) : "";
}
export function customer(r: Row) {
  return {
    id: Number(r.id),
    name:
      str(r.company) ||
      [r.first_name, r.last_name].map(str).filter(Boolean).join(" "),
    email: str(r.email),
  };
}
export function invoiceLink(base: string, r: Row, now = Date.now()) {
  if (
    ![true, 1, "1"].includes(r.approved as boolean) ||
    r.status !== "unpaid" ||
    !/^[-\w]{16,128}$/.test(str(r.hash))
  )
    return null;
  if (r.hash_expires_at) {
    const raw = str(r.hash_expires_at);
    const end = Date.parse(
      /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/.test(raw)
        ? raw.replace(" ", "T") + "Z"
        : raw
    );
    if (!Number.isFinite(end) || end <= now) return null;
  }
  return portalUrl(base) + "/invoice/" + r.hash;
}

export function ticketLink(base: string, id: number) {
  return portalUrl(base) + "/support/ticket/" + id;
}
