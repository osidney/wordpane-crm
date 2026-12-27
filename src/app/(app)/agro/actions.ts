"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireVertical } from "@/server/verticals/access";
import { canUseModule } from "@/lib/auth/crm-access";
import { productInput } from "@/lib/proposals";
import { saveProduct } from "@/server/proposals/service";
import { getSql } from "@/lib/db";
import { proposalsEnabled } from "@/server/proposals/access";

const required = z.string().trim().min(1).max(160);
const optional = z.string().trim().max(180);
const property = z.object({
  id: z.uuid().or(z.literal("")),
  name: required, municipality: optional, crops: optional, season: optional,
  area: z.string().regex(/^(?:\d{1,10}(?:[.,]\d{1,2})?)?$/),
  notes: z.string().trim().max(4000),
  contacts: z.array(z.string().min(1).max(150)).min(1).max(25),
});
const item = z.object({
  id: z.uuid(), sku: optional, category: optional, unit: optional,
  image: z.url({ protocol: /^https$/ }).max(2048).or(z.literal("")),
});
export type AgroActionState = { error?: string; saved?: boolean; href?: string };

export async function saveAgro(_: AgroActionState, form: FormData): Promise<AgroActionState> {
  const actor = await requireVertical("agro", true);
  const org = actor.organizationId;
  const sql = getSql();
  const values = Object.fromEntries(form);
  let href: string | undefined;
  try {
    if (values.kind === "new-product") {
      if (!canUseModule(actor,"proposals",true) || !await proposalsEnabled(org)) return { error: "Sem acesso ao catálogo." };
      const price = typeof values.price === "string" ? values.price.trim() : "";
      const unitCents = /^\d{1,8}(?:[.,]\d{1,2})?$/.test(price) ? Math.round(Number(price.replace(",","."))*100) : NaN;
      const parsed = productInput.safeParse({ name:values.name, description:values.description, unitCents });
      if (!parsed.success) return { error: "Confira o nome, a descrição e o preço unitário." };
      const product = await saveProduct(org,parsed.data);
      href = "/agro?guia=catalogo&produto="+product.id;
    } else if (values.kind === "product") {
      if (!canUseModule(actor,"proposals",true) || !await proposalsEnabled(org)) return { error: "Sem acesso ao catálogo." };
      const parsed = item.safeParse(values);
      if (!parsed.success) return { error: "Confira os campos e use um link HTTPS para a imagem." };
      const { id, sku, category, unit, image } = parsed.data;
      if (values.share === "on" && !image) return { error: "Informe a imagem HTTPS antes de liberar o produto para o WhatsApp." };
      if (image && (new URL(image).username || new URL(image).password)) return { error: "Use uma imagem pública, sem credenciais no endereço." };
      const [saved] = await sql`
        insert into agro_catalog_item (organization_id,product_id,sku,category,unit,image_url,share_on_whatsapp)
        select organization_id,id,${sku},${category},${unit},${image},${values.share === "on" && !!image} from proposal_product
        where organization_id=${org} and id=${id} and archived_at is null
        on conflict (organization_id,product_id) do update set
          sku=excluded.sku,category=excluded.category,unit=excluded.unit,image_url=excluded.image_url,share_on_whatsapp=excluded.share_on_whatsapp
        returning product_id`;
      if (!saved) return { error: "Produto não encontrado." };
    } else {
      if (!canUseModule(actor,"contacts")) return { error: "Sem acesso aos contatos." };
      const parsed = property.safeParse({ ...values, contacts: [...new Set(form.getAll("contacts"))] });
      if (!parsed.success) return { error: "Confira o nome, a área e selecione de um a 25 contatos." };
      const { id,name,municipality,crops,season,area,notes,contacts } = parsed.data;
      const fields = { name,municipality,crops,season,area_hectares:area ? area.replace(",",".") : null,notes };
      const saved = await sql.begin(async tx => {
        const visible = await tx`select c.id from contact c where c.organization_id=${org} and c.archived_at is null and c.id in ${tx(contacts)}
          and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)`;
        if (visible.length !== contacts.length) return false;
        const [row] = id
          ? await tx<{id:string}[]>`update agro_property set ${tx(fields)} where organization_id=${org} and id=${id} returning id`
          : await tx<{id:string}[]>`insert into agro_property ${tx({organization_id:org,...fields})} returning id`;
        if (!row) return false;
        await tx`delete from agro_property_contact where organization_id=${org} and property_id=${row.id}`;
        await tx`insert into agro_property_contact ${tx(contacts.map(contact_id => ({organization_id:org,property_id:row.id,contact_id})))}`;
        return row.id;
      });
      if (!saved) return { error: "Propriedade ou contato indisponível." };
      href = "/agro?propriedade="+saved;
    }
    revalidatePath("/agro");
    revalidatePath("/inbox");
    revalidatePath("/propostas");
    return { saved: true, href };
  } catch {
    return { error: "Não foi possível salvar. Tente novamente." };
  }
}
