"use server";
import {assigned} from "@/server/ai/center";
import {
  studioOptions,
  imageProvider,
  compatibleModel,
  type ImageProvider,
} from "@/lib/creative-studio";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { resolveAiProvider } from "@/lib/ai/provider";
import { marketingOwner } from "./access";
import { socialAction } from "./social-actions";
import { publication } from "./social-api";
import {
  settings,
  readBrand,
  demo,
  plan,
  artwork,
  CreativeError,
  type SocialBrand,
} from "./social-creative-ai";
import type { SocialAsset } from "./social-creative-assets";

const brief = z.string().trim().min(1).max(1500);
const context = z.string().trim().max(500).optional();
const input = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("load"),
    offset: z.number().int().min(0).max(100000),
  }),
  z.object({
    action: z.literal("settings"),
    config: settings,
    token: z.string().trim().max(4096),
    forget: z.boolean(),
  }),
  z.object({ action: z.literal("reference"), id: z.uuid().nullable() }),
  z.object({ action: z.literal("text"), brief, context }),
  z.object({
    action: z.literal("art"),
    title: z.string().trim().min(1).max(85),
    brief,
    ai: z.boolean(),
    options: studioOptions.optional(),
  }),
  z.object({
    action: z.literal("batch"),
    context,
    brief,
    accounts: publication.shape.accounts,
    key: z.string().min(1).max(80),
    dates: z.array(z.iso.datetime()).min(1).max(12),
  }),
]);
type CreativeResult = {
  error?: string;
  message?: string;
  config?: SocialBrand;
  configured?: boolean;
  demo?: boolean;
  currentModel?: string;
  imageProvider?: ImageProvider;
  assets?: SocialAsset[];
  more?: boolean;
  image?: SocialAsset;
  suggestion?: { title: string; caption: string; prompt: string };
};
export async function creativeAction(
  payload: z.input<typeof input>,
): Promise<CreativeResult> {
  const user = await marketingOwner();
  const parsed = input.safeParse(payload);
  if (!parsed.success || !user)
    return { error: "Revise os campos e o acesso ao Marketing." };
  const org = user.organizationId,
    sql = getSql(),
    q = parsed.data;
  if (
    !checkRateLimit("social-creative:" + org, { max: 60, windowMs: 60000 })
      .allowed
  )
    return { error: "Aguarde um minuto." };
  try {
    if (q.action === "load") {
      const assets = await sql<
        SocialAsset[]
      >`select id,name,url,kind from marketing_social_asset where organization_id=${org} order by created_at desc,id limit 13 offset ${q.offset}`;
      const provider = await resolveAiProvider(org);
      const brand = await readBrand(org);
      return {
        ...brand,
        imageProvider: imageProvider(
          "crm",
          (await assigned(org,"image"))?.baseUrl??(provider.ok ? provider.provider.baseUrl : undefined),
        ),
        demo: demo(),
        assets: assets.slice(0, 12),
        more: assets.length > 12,
        currentModel: provider.ok
          ? provider.provider.model
          : "Sem modelo configurado",
      };
    }
    const ref =
      q.action === "reference"
        ? q.id
        : q.action === "settings"
          ? q.config.referenceId
          : undefined;
    if (ref) {
      const [owned] =
        await sql`select id from marketing_social_asset where organization_id=${org} and id=${ref} and kind='image'`;
      if (!owned)
        return { error: "Escolha uma imagem da biblioteca desta empresa." };
    }
    if (q.action === "reference") {
      const { config } = await readBrand(org);
      await sql`insert into marketing_social_brand as b (organization_id,settings) values (${org},${JSON.stringify({ ...config, referenceId: q.id ?? undefined })}::text::jsonb)
      on conflict(organization_id) do update set settings=case when ${!q.id} then b.settings-'referenceId' else jsonb_set(b.settings,'{referenceId}',to_jsonb(${q.id}::text)) end`;
      return {
        ...(await readBrand(org)),
        message: q.id ? "Referência da marca salva." : "Referência removida.",
      };
    }
    if (q.action === "settings") {
      const secret =
        q.config.source !== "crm" && q.token && !q.forget
          ? JSON.stringify(encryptSecret(q.token))
          : null;
      await sql`insert into marketing_social_brand as b (organization_id,settings,secret) values (${org},${JSON.stringify(q.config)}::text::jsonb,${secret}::text::jsonb)
 on conflict(organization_id) do update set settings=excluded.settings,secret=case when ${q.forget || q.config.source === "crm"} then null when b.settings->>'source'=excluded.settings->>'source' then coalesce(excluded.secret,b.secret) else excluded.secret end`;
      return { ...(await readBrand(org)), message: "Marca e modelos salvos." };
    }
    if (q.action === "text")
      return { suggestion: (await plan(org, q.brief, 1, q.context))[0] };
    if (q.action === "art") {
      if (q.ai && q.options?.model) {
        const { config } = await readBrand(org);
        const connection =
          config.source === "crm" ? await resolveAiProvider(org) : undefined;
        const provider = imageProvider(
          config.source,
          (config.source==="crm"?(await assigned(org,"image"))?.baseUrl:undefined)??(connection?.ok ? connection.provider.baseUrl : undefined),
        );
        if (!compatibleModel(provider, q.options.model, config.imageModel))
          return { error: "Escolha um modelo compatível com a conexão salva." };
      }
      return {
        image: await artwork(org, q.brief, q.title, q.ai, q.options),
        message: "Arte salva na biblioteca. Confira antes de usar.",
      };
    }
    const dates = q.dates;
    if (
      dates.some(
        (date, i) =>
          Date.parse(date) < Date.now() + 60000 ||
          (i && Date.parse(date) <= Date.parse(dates[i - 1]!)),
      )
    )
      return { error: "Escolha datas futuras em ordem crescente." };
    const result = await socialAction({ action: "load", key: q.key });
    const channels = q.accounts.map(
      (id) => result.accounts?.find((a) => a.id === id)?.platform,
    );
    if (channels.some((x) => !x))
      return { error: "Selecione contas disponíveis." };
    const suggestions = await plan(
      org,
      q.brief +
        "\nRedes: " +
        channels.join(", ") +
        "\nDatas UTC: " +
        dates.join(", "),
      dates.length,
      q.context,
    );
    const batch = suggestions.map(({ title, caption }, i) => ({
      organization_id: org,
      id: crypto.randomUUID(),
      simulation: demo(),
      owner_id: user.userId,
      key_id: q.key,
      document: publication.parse({
        caption,
        title,
        media: "",
        type: "image",
        schedule: dates[i],
        accounts: q.accounts,
      }),
    }));
    await sql`insert into marketing_social_post(organization_id,id,simulation,owner_id,key_id,document)
 select organization_id,id,simulation,owner_id,key_id,document from jsonb_to_recordset(${JSON.stringify(batch)}::text::jsonb) as p(organization_id text,id uuid,simulation boolean,owner_id text,key_id text,document jsonb)`;
    return {
      message:
        batch.length +
        " rascunhos adicionados ao calendário. Revise as mídias antes de aprovar.",
    };
  } catch (e) {
    if (e instanceof CreativeError) return { error: e.message };
    return {
      error:
        q.action === "art"
          ? "Não foi possível criar a arte. Confira a marca, o saldo, a chave e se o modelo gera imagens."
          : "Não foi possível concluir. Verifique o acesso e as configurações.",
    };
  }
}
