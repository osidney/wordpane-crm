import { z } from "zod";
import { salvyStatus, type SalvyLine } from "@/lib/salvy";

export class SalvyError extends Error {
  constructor(
    message: string,
    readonly uncertain = false,
  ) {
    super(message);
  }
}

export function keyMode(key: string) {
  if (!/^salvy_(test|prod)_[a-zA-Z0-9._~-]{8,400}$/.test(key))
    throw new SalvyError(
      "Informe uma chave de empresa Salvy de teste ou produção.",
    );
  if (key.startsWith("salvy_test_")) return "test";
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new SalvyError("O simulador aceita apenas chaves de teste.");
  return "prod";
}

const lineSchema = z
  .object({
    id: z.string().min(1).max(90),
    productType: z.literal("mobile-did"),
    phoneNumber: z.string().max(30).nullable(),
    name: z.string().nullable().optional(),
    status: z.string(),
  })
  .transform((data): SalvyLine => ({
    id: data.id,
    name: data.name?.trim() || "Linha virtual",
    number: data.phoneNumber || "",
    status: Object.hasOwn(salvyStatus, data.status)
      ? (data.status as SalvyLine["status"])
      : "blocked",
  }));

const directory = z.object({
  data: z.array(lineSchema),
  pagination: z.object({
    page: z.number().int().positive(),
    totalPages: z.number().int().nonnegative(),
  }),
});
const areas = z.object({
  data: z.array(
    z.object({
      areaCode: z.number().int().min(11).max(99),
      available: z.boolean(),
    }),
  ),
});

async function request<T>(
  key: string,
  path: string,
  response: z.ZodType<T>,
  body?: object,
) {
  keyMode(key);
  try {
    const res = await fetch("https://api.salvy.com.br/api/v3/" + path, {
      method: body ? "POST" : "GET",
      signal: AbortSignal.timeout(12000),
      redirect: "error",
      cache: "no-store",
      headers: {
        Authorization: "Bearer " + key,
        Accept: "application/json",
        ...(body && { "Content-Type": "application/json" }),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      if (res.status === 401 || res.status === 403)
        throw new SalvyError(
          body
            ? "Confira se a chave permite criar números virtuais na Salvy."
            : "A Salvy recusou o acesso. Confira a chave e a permissão de leitura de linhas.",
        );
      if (res.status === 429)
        throw new SalvyError(
          "Limite de consultas da Salvy atingido. Aguarde antes de tentar novamente.",
        );
      if (body && [400, 404, 422].includes(res.status))
        throw new SalvyError(
          "A Salvy recusou o pedido. Verifique o nome e a disponibilidade do DDD.",
        );
      throw new Error();
    }
    return response.parse(await res.json());
  } catch (err) {
    if (err instanceof SalvyError) throw err;
    throw new SalvyError(
      body
        ? "Não houve confirmação da Salvy. Confira suas linhas antes de fazer outro pedido."
        : "Não foi possível consultar a Salvy. Confira a conexão e tente atualizar.",
      !!body,
    );
  }
}

export async function getNumbers(key: string, page: number) {
  const data = await request(
    key,
    `phone-accounts?productType=mobile-did&page=${page}&pageSize=12`,
    directory,
  );
  return {
    lines: data.data,
    page: data.pagination.page,
    pages: Math.max(1, data.pagination.totalPages),
  };
}
export async function getAreaCodes(key: string) {
  const result = await request(
    key,
    "area-codes?productType=mobile-did&available=true",
    areas,
  );
  return result.data
    .filter((item) => item.available)
    .map((item) => item.areaCode);
}
export function createNumber(key: string, areaCode: number, name: string) {
  return request(key, "phone-accounts/mobile-did", lineSchema, {
    areaCode,
    name,
  });
}
