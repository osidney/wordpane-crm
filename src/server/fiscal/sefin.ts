import { request } from "node:https";
import { gunzipSync, gzipSync } from "node:zlib";
import { DOMParser, type Element } from "@xmldom/xmldom";
import { z } from "zod";
import { FiscalError } from "./provider";
import {
  buildCancellation,
  buildDps,
  dpsId,
  environmentCode,
  idPattern,
  keyPattern,
  money,
  namespace,
  type SefinAccess,
  type SefinDps,
} from "./sefin-xml";

export {
  buildDps,
  dpsId,
  validateDps,
  type SefinAccess,
  type SefinDps,
  type SefinIssuer,
} from "./sefin-xml";

export type SefinResult = {
  state: "issued" | "cancelled" | "unknown" | "error" | "cancelling";
  remote: string | null;
  number: string | null;
  xml: string | null;
  eventXml?: string;
  reason: string | null;
};

const maxBytes = 2 * 1024 * 1024;
const message = z.object({
  codigo: z.string().optional(),
  Codigo: z.string().optional(),
});
const responseSchema = z.object({
  tipoAmbiente: z.union([z.literal(1), z.literal(2)]),
  idDps: z.string().regex(idPattern).nullish(),
  idDPS: z.string().regex(idPattern).nullish(),
  chaveAcesso: z.string().regex(keyPattern).nullish(),
  nfseXmlGZipB64: z.string().nullish(),
  eventoXmlGZipB64: z.string().nullish(),
  erros: z.array(message).nullish(),
  erro: message.nullish(),
});

type Reply = {
  status: number;
  data?: z.infer<typeof responseSchema>;
};

function invalid(): never {
  throw new Error("Retorno fiscal inconclusivo.");
}

// A raiz do serviço de produção restrita é diferente da de produção.
// Só se envia o certificado ao host fixo da SEFIN, sem proxy ou redirecionamento.
function transmit(
  access: SefinAccess,
  path: string,
  payload?: Record<string, string>,
): Promise<Reply> {
  const live = environmentCode(access) === "1";
  const body = payload && JSON.stringify(payload);
  return new Promise((resolve, reject) => {
    const req = request(
      {
        hostname: live
          ? "sefin.nfse.gov.br"
          : "sefin.producaorestrita.nfse.gov.br",
        path: (live ? "/SefinNacional" : "/API/SefinNacional") + path,
        method: body ? "POST" : "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": "WordPane-CRM/NFSe",
          ...(body && {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(body),
          }),
        },
        agent: false,
        cert: access.cert,
        key: access.key,
        rejectUnauthorized: true,
        minVersion: "TLSv1.2",
        signal: AbortSignal.timeout(15000),
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            res.destroy();
            reject(new Error("Retorno fiscal excede o limite."));
          } else chunks.push(chunk);
        });
        res.on("end", () => {
          try {
            const status = res.statusCode ?? 0;
            if (!res.complete) invalid();
            if ([401, 403, 404].includes(status)) return resolve({ status });
            const data = responseSchema.parse(
              JSON.parse(Buffer.concat(chunks).toString("utf8")),
            );
            if (String(data.tipoAmbiente) !== environmentCode(access))
              invalid();
            resolve({ status, data });
          } catch {
            reject(new Error("Resposta fiscal inválida."));
          }
        });
      },
    );
    req.on("error", reject);
    req.end(body);
  });
}

function ensureNetwork() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new FiscalError(
      "A conexão com a NFS-e Nacional está desativada no simulador local.",
    );
}

function pack(xml: string) {
  return gzipSync(xml).toString("base64");
}

function documentRoot(value: string | null | undefined, expected: string) {
  if (!value) invalid();
  const bytes = gunzipSync(Buffer.from(value, "base64"), {
    maxOutputLength: maxBytes,
  });
  const xml = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    bytes,
  );
  if (
    /<!DOCTYPE|<!ENTITY|<\?/i.test(
      xml.replace(/^\uFEFF?<\?xml\s[^?]*\?>/, ""),
    ) ||
    (xml.match(/</g)?.length ?? 0) > 5000
  )
    invalid();
  const root = new DOMParser({ onError: invalid }).parseFromString(
    xml,
    "application/xml",
  ).documentElement;
  if (!root || root.localName !== expected || root.namespaceURI !== namespace)
    invalid();
  return { root, xml };
}

function child(root: Element, name: string) {
  const matches = Array.from(root.children).filter(
    (node) => node.localName === name,
  );
  if (
    matches.length > 1 ||
    (matches[0] && matches[0].namespaceURI !== namespace)
  )
    invalid();
  return matches[0];
}

function requireChild(root: Element, name: string): Element {
  return child(root, name) ?? invalid();
}

function field(root: Element, path: string) {
  let current = root;
  for (const name of path.split("/")) current = requireChild(current, name);
  if (current.children.length) invalid();
  return current.textContent?.trim() ?? "";
}

// Uma série já usada fora do CRM pode gerar E0014. Conferir os dados da
// declaração evita atribuir uma nota de outro serviço à cobrança local.
function invoice(
  access: SefinAccess,
  reply: Reply,
  id: string,
  expected?: SefinDps,
): SefinResult {
  const { status, data } = reply;
  if (
    ![200, 201].includes(status) ||
    !data?.chaveAcesso ||
    data.erro ||
    data.erros?.length
  )
    invalid();
  const key = data.chaveAcesso;
  const { root, xml } = documentRoot(data.nfseXmlGZipB64, "NFSe");
  const info = requireChild(root, "infNFSe");
  const number = field(info, "nNFSe");
  const dps = requireChild(requireChild(info, "DPS"), "infDPS");
  const source = dps.getAttribute("Id");
  const cnpj = field(dps, "prest/CNPJ");
  if (
    !source ||
    !idPattern.test(source) ||
    info.getAttribute("Id") !== "NFS" + key ||
    !["100", "107"].includes(field(info, "cStat")) ||
    !/^\d{1,13}$/.test(number) ||
    number.padStart(13, "0") !== key.slice(23, 36) ||
    key.slice(9, 23) !== cnpj ||
    field(info, "emit/CNPJ") !== cnpj ||
    source.slice(11, 25) !== cnpj ||
    source.slice(3, 10) !== key.slice(0, 7) ||
    field(dps, "tpAmb") !== environmentCode(access) ||
    (id.startsWith("DPS") ? id !== source : id !== key) ||
    (data.idDps && data.idDps !== source) ||
    (data.idDPS && data.idDPS !== source)
  )
    invalid();

  if (expected) {
    const substitute = child(dps, "subst");
    const customer = expected.customer.cpfCnpj;
    const total = field(dps, "valores/vServPrest/vServ");
    if (
      source !== dpsId(expected) ||
      expected.issuer.cnpj !== cnpj ||
      field(dps, "tpEmit") !== "1" ||
      field(dps, "cLocEmi") !== expected.issuer.municipality ||
      field(dps, "nDPS") !== expected.number ||
      field(dps, "serie").padStart(5, "0") !==
        expected.issuer.series.padStart(5, "0") ||
      expected.substituteKey !==
        (substitute && field(substitute, "chSubstda")) ||
      field(dps, "toma/" + (customer.length === 11 ? "CPF" : "CNPJ")) !==
        customer ||
      field(dps, "dCompet") !== expected.competence ||
      field(dps, "serv/cServ/cTribNac") !== expected.code ||
      field(dps, "serv/cServ/xDescServ") !==
        expected.description.trim().replace(/\s+/g, " ") ||
      (total.includes(".") ? total : total + ".00") !== money(expected.amount)
    )
      invalid();
  }
  return { state: "issued", remote: key, number, xml, reason: null };
}

const cancellations = ["101101", "105102", "105104", "305101"] as const;
function event(access: SefinAccess, key: string, code: string, reply: Reply) {
  if (![200, 201].includes(reply.status)) invalid();
  const { root, xml } = documentRoot(reply.data?.eventoXmlGZipB64, "evento");
  const info = requireChild(root, "infEvento");
  const request = requireChild(requireChild(info, "pedRegEvento"), "infPedReg");
  if (
    info.getAttribute("Id") !== "EVT" + key + code + "001" ||
    request.getAttribute("Id") !== "PRE" + key + code ||
    field(request, "tpAmb") !== environmentCode(access) ||
    field(request, "chNFSe") !== key ||
    (code === "101101" && field(request, "CNPJAutor") !== key.slice(9, 23)) ||
    !child(request, "e" + code)
  )
    invalid();
  return xml;
}

function result(
  state: SefinResult["state"],
  reason: string | null,
  remote: string | null = null,
): SefinResult {
  return { state, remote, number: null, xml: null, reason };
}

function rejection({ status, data }: Reply) {
  if ([401, 403].includes(status))
    return "Acesso recusado pela SEFIN. Confira o ambiente e o certificado A1.";
  if (![400, 422].includes(status) || !data) return null;
  const errors = [...(data.erros ?? []), ...(data.erro ? [data.erro] : [])];
  const codes = errors
    .map((e) => e.codigo ?? e.Codigo ?? "")
    .filter((code) => /^E\d{4}$/.test(code));
  if (!codes.length || codes.includes("E0014")) return null;
  // Somente dicas locais, pois Descricao e Complemento podem conter dados pessoais.
  const guidance: Record<string, string> = {
    E0001: "Confira a versão do leiaute aceita pela SEFIN.",
    E0008: "Confira a data e o relógio do servidor.",
    E0010: "Revise a série de emissão por API.",
    E0016: "A competência é anterior à adesão do município.",
    E0038: "Confirme se o município está ativo no sistema nacional.",
    E0039: "O município precisa habilitar o Emissor Nacional.",
    E0046: "Uma nota cancelada não pode ser substituída.",
    E0050: "O prazo municipal para substituição terminou.",
    E0116: "Informe a inscrição municipal do prestador.",
    E0119: "Confira a autorização da inscrição municipal para emitir notas.",
    E0120: "O cadastro municipal não permite informar a inscrição municipal.",
    E0310: "Confira o código nacional de tributação do serviço.",
    E0312: "Confira se o serviço é autorizado pelo município.",
    E0314: "Confira o código de tributação municipal do serviço.",
    E0714:
      "A assinatura da DPS não foi aceita. Confira o certificado e o leiaute.",
    E0718: "Use o certificado A1 do prestador indicado na DPS.",
    E0822: "O prazo municipal de cancelamento terminou.",
    E0823: "O valor da nota supera o limite municipal de cancelamento.",
  };
  const tip = codes.map((code) => guidance[code]).find(Boolean);
  return (
    "Rejeição da SEFIN (" +
    codes.slice(0, 5).join(", ") +
    "). " +
    (tip ?? "Confira os dados fiscais no Emissor Nacional.")
  );
}

const noConfirmation =
  "Sem confirmação da SEFIN. Consulte a DPS antes de qualquer nova emissão.";

export async function querySefin(
  access: SefinAccess,
  id: string,
  expected?: SefinDps,
): Promise<SefinResult> {
  ensureNetwork();
  const byDps = idPattern.test(id);
  if (!byDps && !keyPattern.test(id))
    throw new FiscalError("Identificador da DPS ou chave de acesso inválida.");
  try {
    let key = id;
    if (byDps) {
      const { status, data } = await transmit(access, "/dps/" + id);
      if (
        status !== 200 ||
        !data?.chaveAcesso ||
        (data.idDps && data.idDps !== id)
      )
        invalid();
      key = data.chaveAcesso;
    }
    const path = "/nfse/" + key;
    const response = await transmit(access, path);
    if (response.data?.chaveAcesso !== key) invalid();
    const note = invoice(access, response, id, expected);
    // O XML de autorização original é imutável. Consultar também os eventos
    // de cancelamento direto, por substituição, por análise e de ofício.
    const events = await Promise.allSettled(
      cancellations.map(async (code) => {
        const answer = await transmit(access, path + "/eventos/" + code + "/1");
        return answer.status === 404 ? null : event(access, key, code, answer);
      }),
    );
    for (const e of events) {
      if (e.status === "fulfilled" && e.value)
        return { ...note, state: "cancelled", eventXml: e.value };
    }
    if (events.some((e) => e.status === "rejected")) invalid();
    return note;
  } catch {
    return result("unknown", noConfirmation);
  }
}

export async function issueSefin(
  access: SefinAccess,
  input: SefinDps,
): Promise<SefinResult> {
  ensureNetwork();
  const xml = buildDps(access, input);
  const id = dpsId(input);
  try {
    const response = await transmit(access, "/nfse", {
      dpsXmlGZipB64: pack(xml),
    });
    const reason = rejection(response);
    if (reason) return result("error", reason);
    return invoice(access, response, id, input);
  } catch {
    // A SEFIN pode já ter emitido a nota antes de um timeout. Só usar GET.
    return querySefin(access, id, input);
  }
}

export async function cancelSefin(
  access: SefinAccess,
  key: string,
  cnpj: string,
  reason: string,
): Promise<SefinResult> {
  ensureNetwork();
  const xml = buildCancellation(access, key, cnpj, reason);
  try {
    const response = await transmit(access, "/nfse/" + key + "/eventos", {
      pedidoRegistroEventoXmlGZipB64: pack(xml),
    });
    const denied = rejection(response);
    if (denied) return result("issued", denied, key);
    return {
      ...result("cancelled", null, key),
      eventXml: event(access, key, "101101", response),
    };
  } catch {
    return result(
      "cancelling",
      "Cancelamento ainda sem confirmação. Consulte os eventos da nota.",
      key,
    );
  }
}
