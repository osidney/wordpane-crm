"use server";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { marketingOwner } from "./access";
import {
  credsSchema,
  providers,
  type Provider,
  normalize,
} from "./paid-intake";
import { readSubmission } from "@/server/forms/payload";
import type { FormMapping } from "@/lib/form-mapping";

type Connector = {
  id: string;
  name: string;
  provider: Provider;
  page: string;
  form: string;
  result: string | null;
  received: string | null;
};
type State = {
  error?: string;
  notice?: string;
  hooks?: { id: string; name: string }[];
  items?: Connector[];
  url?: string;
};
const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("list") }),
  z.object({ op: z.literal("remove"), id: z.uuid() }),
  z.object({ op: z.literal("test"), hook: z.uuid(), provider: providers }),
  z.object({
    op: z.literal("add"),
    provider: providers,
    hook: z.uuid(),
    page: z.string().regex(/^\d{0,40}$/),
    form: z.string().regex(/^[a-zA-Z0-9_-]{0,100}$/),
    credentials: credsSchema,
  }),
]);
export async function paidIntakeAction(raw: unknown): Promise<State> {
  const s = await marketingOwner();
  if (!s)
    return { error: "Apenas o proprietário pode gerenciar as integrações." };
  const data = input.safeParse(raw);
  if (!data.success)
    return {
      error:
        "Confira os campos. Use uma chave aleatória com pelo menos 16 caracteres e sem espaços.",
    };
  const p = data.data,
    db = getSql(),
    org = s.organizationId;
  let notice = "";
  try {
    if (p.op === "add" || p.op === "test") {
      const [hook] = await db<
        { mapping: FormMapping }[]
      >`select mapping from form_hook where organization_id=${org} and id=${p.hook} and owner_id is not null and draft is null and published is null`;
      if (!hook)
        return { error: "Escolha um webhook de formulário com responsável." };
      if (p.op === "test") {
        const example = normalize(p.provider, {
          lead_id: "test",
          campaign_id: "123",
          name: "Teste",
          email: "teste@example.com",
          field_data: [{ name: "email", values: ["teste@example.com"] }],
          user_column_data: [
            { column_id: "EMAIL", string_value: "teste@example.com" },
          ],
        });
        try {
          await readSubmission(example.request, hook.mapping);
        } catch {
          return {
            error:
              "Revise o mapeamento do webhook. O exemplo não passou na validação.",
          };
        }
        notice =
          "Exemplo validado localmente. Nenhuma credencial foi verificada e nenhum contato foi salvo.";
      } else {
        if (
          p.provider === "meta" &&
          (!p.page ||
            !p.credentials.appSecret ||
            !p.credentials.token ||
            p.credentials.key === p.credentials.appSecret ||
            p.credentials.key === p.credentials.token)
        )
          return {
            error:
              "Informe a página, o segredo do aplicativo, o token da página e uma chave de verificação independente.",
          };
        const creds = encryptSecret(JSON.stringify(p.credentials));
        const inserted =
          await db`insert into paid_intake (id,organization_id,hook_id,provider,page_id,form_id,credentials)
 values(${randomUUID()},${org},${p.hook},${p.provider},${p.provider === "meta" ? p.page : ""},${p.form},${db.json(creds)})
 on conflict do nothing returning id`;
        if (!inserted.length)
          return {
            error:
              "Essa conexão já existe. Para trocar as credenciais, desative-a e conecte novamente.",
          };
        notice =
          "Entrada criada. Configure o endereço abaixo na plataforma de origem.";
      }
    }
    if (p.op === "remove") {
      await db`delete from paid_intake where id=${p.id} and organization_id=${org}`;
      notice =
        "A conexão foi desativada. Os registros recebidos foram preservados.";
    }
    const hooks = await db<
      { id: string; name: string }[]
    >`select id,name from form_hook where organization_id=${org} and draft is null and published is null and owner_id is not null order by name`;
    const items = await db<
      Connector[]
    >`select p.id,h.name,p.provider,p.page_id as page,p.form_id as form,p.last_result as result,p.last_seen_at::text as received
 from paid_intake p join form_hook h on h.organization_id=p.organization_id and h.id=p.hook_id where p.organization_id=${org} order by p.created_at desc`;
    return {
      notice,
      hooks: [...hooks],
      items: [...items],
      url: new URL("/api/webhooks/paid-leads/", getEnv().APP_BASE_URL).href,
    };
  } catch {
    return {
      error:
        "Não foi possível consultar ou alterar a integração. Atualize e tente novamente.",
    };
  }
}
