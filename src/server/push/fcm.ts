import { createPrivateKey, sign, type KeyObject } from "node:crypto";
import { z } from "zod";
import { getEnv } from "@/lib/env";

const credentials = z.object({
  project_id: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  client_email: z.string().email(),
  private_key: z.string(),
});
type Config = {
  projectId: string;
  email: string;
  key: KeyObject;
  origin: string;
};
let configured: Config | undefined;
export function pushConfig(): Config | undefined {
  if (process.env.NATIVE_PUSH !== "on" || !process.env.FCM_SERVICE_ACCOUNT_JSON)
    return;
  if (configured) return configured;
  try {
    const origin = new URL(getEnv().APP_BASE_URL);
    if (origin.protocol !== "https:") return;
    const data = credentials.parse(
      JSON.parse(process.env.FCM_SERVICE_ACCOUNT_JSON),
    );
    const key = createPrivateKey(data.private_key);
    if (key.asymmetricKeyType !== "rsa") return;
    configured = {
      projectId: data.project_id,
      email: data.client_email,
      key,
      origin: origin.origin,
    };
    return configured;
  } catch {
    return;
  }
}

const oauth = "https://oauth2.googleapis.com/token";
const encode = (obj: object) =>
  Buffer.from(JSON.stringify(obj)).toString("base64url");
async function authorize(config: Config) {
  const iat = Math.floor(Date.now() / 1000);
  const assertion =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: config.email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: oauth,
      iat,
      exp: iat + 3600,
    });
  const signature = sign(
    "RSA-SHA256",
    Buffer.from(assertion),
    config.key,
  ).toString("base64url");
  const response = await fetch(oauth, {
    method: "POST",
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: assertion + "." + signature,
    }),
  });
  if (!response.ok) throw Error("OAuth");
  const result = z
    .object({
      access_token: z.string().min(1),
      expires_in: z.number().positive(),
    })
    .parse(await response.json());
  return {
    value: result.access_token,
    until: Date.now() + (result.expires_in - 60) * 1000,
  };
}
let cached: Awaited<ReturnType<typeof authorize>> | undefined;
let pending: ReturnType<typeof authorize> | undefined;
async function accessToken(config: Config) {
  if (cached && cached.until > Date.now()) return cached.value;
  pending ??= authorize(config).finally(() => {
    pending = undefined;
  });
  cached = await pending;
  return cached.value;
}

export async function deliver(config: Config, token: string) {
  const bearer = await accessToken(config);
  const response = await fetch(
    "https://fcm.googleapis.com/v1/projects/" +
      config.projectId +
      "/messages:send",
    {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: "Bearer " + bearer,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token,
          notification: {
            title: "Nova mensagem",
            body: "Abra a caixa de entrada do CRM.",
          },
          data: { type: "inbox", origin: config.origin },
          android: { ttl: "300s", priority: "high" },
          apns: {
            headers: {
              "apns-expiration": String(Math.floor(Date.now() / 1000) + 300),
            },
          },
        },
      }),
    },
  );
  if (response.ok) {
    await response.body?.cancel();
    return "sent";
  }
  if (response.status === 401) cached = undefined;
  const payload = await response.json().catch(() => null);
  if (
    response.status === 404 &&
    Array.isArray(payload?.error?.details) &&
    payload.error.details.some(
      (item: { errorCode?: string }) => item?.errorCode === "UNREGISTERED",
    )
  )
    return "remove";
  throw Error("FCM");
}
