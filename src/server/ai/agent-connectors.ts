import { request } from "node:https";
import { sign } from "node:crypto";
import { lookupPublico } from "@/server/inbox/descarga-remota";
import { connectorSchema, type Connector } from "@/lib/agent-connectors";
import { encryptSecret, decryptSecret } from "@/lib/crypto";

export class ConnectorError extends Error {}
function read(url: string, authorization = "", form = ""): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request(
      new URL(url),
      {
        lookup: lookupPublico,
        agent: false,
        signal: AbortSignal.timeout(9000),
        method: form ? "POST" : "GET",
        headers: {
          ...(authorization ? { Authorization: authorization } : {}),
          ...(form
            ? { "Content-Type": "application/x-www-form-urlencoded" }
            : {}),
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.destroy();
          reject(
            new ConnectorError(
              "HTTP " +
                res.statusCode +
                ". Confira o endereço, a credencial e o acesso de leitura.",
            ),
          );
          return;
        }
        let raw = "";
        res.setEncoding("utf8");
        res.on("error", reject);
        res.on("data", (chunk) => {
          raw += chunk;
          if (raw.length > 1500000)
            res.destroy(
              new ConnectorError(
                "Resposta muito grande. Reduza o intervalo ou filtre a origem.",
              ),
            );
        });
        res.on("end", () => resolve(raw));
      },
    );
    req.on("error", reject);
    req.end(form || undefined);
  });
}
async function google(c: Connector, transport: typeof read) {
  const { client_email, private_key } = JSON.parse(c.secret);
  if (
    typeof client_email !== "string" ||
    !client_email.endsWith(".gserviceaccount.com") ||
    typeof private_key !== "string"
  )
    throw Error();
  const endpoint = "https://oauth2.googleapis.com/token";
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: client_email,
      aud: endpoint,
      iat: now,
      exp: now + 600,
      scope:
        "https://www.googleapis.com/auth/" +
        (c.kind === "sheets" ? "spreadsheets" : "drive") +
        ".readonly",
    });
  const assertion =
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), private_key).toString("base64url");
  const token = JSON.parse(
    await transport(
      endpoint,
      "",
      new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }).toString(),
    ),
  ).access_token;
  if (typeof token !== "string" || !token) throw Error();
  return "Bearer " + token;
}
function at(row: unknown, path: string): unknown {
  for (const key of path.split(".").filter(Boolean)) {
    if (!row || typeof row !== "object" || !Object.hasOwn(row, key)) return;
    row = (row as Record<string, unknown>)[key];
  }
  return row;
}
function lines(input: unknown, fields: string[]) {
  const rows = Array.isArray(input) ? input : [input];
  return rows
    .map((record) =>
      fields
        .flatMap((field) => {
          const val = at(record, field);
          return (typeof val === "string" ||
            typeof val === "number" ||
            typeof val === "boolean") &&
            String(val).trim()
            ? [field + " = " + String(val).trim()]
            : [];
        })
        .join(" · "),
    )
    .filter(Boolean)
    .join("\n");
}
export async function consult(raw: Connector, transport = read) {
  const c = connectorSchema.parse(raw);
  let text = "",
    auth = "";
  if (c.kind === "sheets" || c.kind === "drive") {
    auth = await google(c, transport);
    if (c.kind === "sheets") {
      const sheet = JSON.parse(
        await transport(
          "https://sheets.googleapis.com/v4/spreadsheets/" +
            c.address +
            "/values/" +
            encodeURIComponent(c.range),
          auth,
        ),
      );
      const [headers, ...rows] = sheet.values;
      text = rows
        .map((r: string[]) =>
          r
            .map((v, i) =>
              v ? (headers[i] || "Coluna " + (i + 1)) + " = " + v : "",
            )
            .filter(Boolean)
            .join(" · "),
        )
        .join("\n");
    } else {
      const file = "https://www.googleapis.com/drive/v3/files/" + c.address;
      const mime = JSON.parse(
        await transport(file + "?fields=mimeType", auth),
      ).mimeType;
      if (
        ![
          "application/vnd.google-apps.document",
          "text/plain",
          "text/csv",
        ].includes(mime)
      )
        throw new ConnectorError("Escolha um documento Google, TXT ou CSV.");
      text = await transport(
        file +
          (mime.startsWith("text/")
            ? "?alt=media"
            : "/export?mimeType=text%2Fplain"),
        auth,
      );
    }
  } else if (c.kind === "woocommerce") {
    auth = "Basic " + Buffer.from(c.secret).toString("base64");
    const pages: string[] = [];
    for (let page = 1; page <= 10; page++) {
      const items = JSON.parse(
        await transport(
          c.address.replace(/\/$/, "") +
            "/wp-json/wc/v3/products?status=publish&per_page=50&page=" +
            page,
          auth,
        ),
      );
      if (!Array.isArray(items)) throw Error();
      pages.push(
        lines(
          items.filter(
            (p) =>
              p.status === "publish" &&
              ["visible", "catalog"].includes(p.catalog_visibility),
          ),
          ["name", "sku", "price", "stock_status", "permalink"],
        ),
      );
      if (items.length < 50) break;
      if (page === 10)
        throw new ConnectorError("Catálogo extenso. Use uma API filtrada.");
    }
    text = pages.join("\n");
  } else {
    auth = c.secret ? "Bearer " + c.secret : "";
    const data = JSON.parse(await transport(c.address, auth));
    text = lines(
      at(data, c.path),
      c.fields
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  }
  text = text.trim();
  if (!text || text.includes("\0"))
    throw new ConnectorError(
      "Nenhum conteúdo utilizável. Confira os campos, o caminho ou o intervalo.",
    );
  if (text.length > 30000)
    throw new ConnectorError(
      "A fonte excedeu 30 mil caracteres. Reduza o conteúdo na origem.",
    );
  if ([auth, auth.split(" ")[1], c.secret].some((s) => s && text.includes(s)))
    throw new ConnectorError(
      "A resposta contém a credencial. Revise a origem.",
    );
  return text;
}
export function ticket(org: string, config: Connector) {
  return JSON.stringify(
    encryptSecret(
      JSON.stringify({
        purpose: "source",
        org,
        config,
        expires: Date.now() + 1800000,
      }),
    ),
  );
}
export function openTicket(org: string, value: string) {
  try {
    const t = JSON.parse(decryptSecret(JSON.parse(value)));
    if (t.purpose === "source" && t.org === org && t.expires > Date.now())
      return connectorSchema.parse(t.config);
  } catch {}
  return null;
}
