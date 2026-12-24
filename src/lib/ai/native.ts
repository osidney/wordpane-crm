import type { ChatMessage } from "./index";
import type { Vendor } from "./center";
import { apiRoot } from "./presets";

export type Endpoint = { vendor: Vendor; baseUrl: string; token: string };
function headers(p: Endpoint): Record<string, string> {
  const auth: Record<string, string> = {};
  if (p.vendor === "anthropic") {
    auth["x-api-key"] = p.token;
    auth["anthropic-version"] = "2023-06-01";
  } else if (p.vendor === "google") auth["x-goog-api-key"] = p.token;
  else auth.Authorization = "Bearer " + p.token;
  return { ...auth, "Content-Type": "application/json" };
}
export async function catalog(p: Endpoint) {
  const result = new Set<string>();
  let cursor = "";
  for (let page = 0; page < 5; page++) {
    const url = new URL(
      (p.vendor === "google" ? p.baseUrl : apiRoot(p.baseUrl)) + "/models",
    );
    if (p.vendor === "google") {
      url.searchParams.set("pageSize", "100");
      if (cursor) url.searchParams.set("pageToken", cursor);
    }
    if (p.vendor === "anthropic") {
      url.searchParams.set("limit", "100");
      if (cursor) url.searchParams.set("after_id", cursor);
    }
    const r = await fetch(url, {
      headers: headers(p),
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error("catalog");
    const data = await r.json();
    for (const m of data.models ?? data.data ?? []) {
      if (
        p.vendor === "google" &&
        !m.supportedGenerationMethods?.includes("generateContent")
      )
        continue;
      const id = m.id ?? m.name?.replace(/^models\//, "");
      if (typeof id === "string" && id.length <= 200) result.add(id);
    }
    cursor = data.nextPageToken || (data.has_more && data.last_id) || "";
    if (!cursor) break;
  }
  return [...result].sort();
}
function part(image: string) {
  const match =
    /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
      image,
    );
  if (!match) throw new Error("Imagem incompatível.");
  return { mimeType: match[1], data: match[2] };
}
export function nativeRequest(
  p: Endpoint,
  model: string,
  messages: ChatMessage[],
  temperature?: number,
) {
  const system = messages
    .filter((m) => m.role === "system")
    .map((m) => m.content)
    .join("\n\n");
  const turns = messages.filter((m) => m.role !== "system");
  if (p.vendor === "anthropic")
    return {
      url: p.baseUrl + "/messages",
      body: {
        model,
        max_tokens: 4096,
        system: system || undefined,
        messages: turns.map((m) => {
          const img = m.image && part(m.image);
          return {
            role: m.role,
            content: img
              ? [
                  {
                    type: "image",
                    source: {
                      type: "base64",
                      media_type: img.mimeType,
                      data: img.data,
                    },
                  },
                  { type: "text", text: m.content },
                ]
              : m.content,
          };
        }),
      },
    };
  return {
    url:
      p.baseUrl + "/models/" + encodeURIComponent(model) + ":generateContent",
    body: {
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      contents: turns.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [
          ...(m.image ? [{ inlineData: part(m.image) }] : []),
          { text: m.content },
        ],
      })),
      generationConfig: { temperature, responseMimeType: "application/json" },
    },
  };
}
export async function nativeChat(
  p: Endpoint,
  model: string,
  messages: ChatMessage[],
  signal: AbortSignal,
  temperature?: number,
) {
  const { url, body } = nativeRequest(p, model, messages, temperature);
  const res = await fetch(url, {
    method: "POST",
    headers: headers(p),
    body: JSON.stringify(body),
    signal,
    redirect: "error",
    cache: "no-store",
  });
  if (!res.ok)
    return new Response("Falha ao consultar o modelo.", { status: res.status });
  const data = await res.json();
  const blocks: { text?: string; thought?: boolean }[] =
    data.content ?? data.candidates?.[0]?.content?.parts ?? [];
  const u = data.usageMetadata;
  return Response.json({
    choices: [
      {
        message: {
          content: blocks
            .filter((b) => !b.thought)
            .map((b) => b.text)
            .join(""),
        },
      },
    ],
    usage: {
      prompt_tokens: data.usage?.input_tokens ?? u?.promptTokenCount,
      completion_tokens:
        data.usage?.output_tokens ??
        (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0),
    },
  });
}
export async function geminiArt(
  p: Endpoint,
  model: string,
  prompt: string,
  ratio: string,
  reference?: Buffer,
) {
  const res = await fetch(
    p.baseUrl + "/models/" + encodeURIComponent(model) + ":generateContent",
    {
      method: "POST",
      headers: headers(p),
      signal: AbortSignal.timeout(140000),
      cache: "no-store",
      redirect: "error",
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: prompt },
              ...(reference
                ? [
                    {
                      inlineData: {
                        mimeType: "image/jpeg",
                        data: reference.toString("base64"),
                      },
                    },
                  ]
                : []),
            ],
          },
        ],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: { aspectRatio: ratio },
        },
      }),
    },
  );
  if (!res.ok || Number(res.headers.get("content-length")) > 26000000)
    throw new Error("Não foi possível gerar a imagem.");
  const parts: { inlineData?: { data: string } }[] =
    (await res.json()).candidates?.[0]?.content?.parts ?? [];
  const data = parts.find((p) => p.inlineData)?.inlineData?.data;
  if (!data || data.length > 24000000)
    throw new Error("O modelo não retornou uma imagem.");
  return Buffer.from(data, "base64");
}
