"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { commerceAdmin, fiscalEnabled } from "@/server/commerce-access";
import { requireSession } from "@/lib/auth/session";
import { config, FiscalError, taxFields } from "@/server/fiscal/provider";
import {
  draft,
  receivedCharges,
  operate,
  saveSettings,
  settings,
} from "@/server/fiscal/service";
import { BillingError } from "@/server/asaas/client";

export async function manage(form: FormData) {
  const session = await requireSession();
  const org = session.organizationId;
  if (!commerceAdmin(session) || !(await fiscalEnabled(org)))
    throw new Error("Acesso negado.");
  const field = (k: string) => String(form.get(k) ?? "").trim();
  const pg = getSql();
  let query = "ok=salvo";
  const action = field("action");
  const preparing = field("prepare") === "nova";
  let invoiceId = "";
  try {
    if (action === "config") {
      const taxes = z
        .string()
        .max(4000)
        .parse(field("taxes") || "{}");
      const taxData = z
        .record(z.string(), z.unknown())
        .parse(JSON.parse(taxes));
      if (field("provider") === "asaas") {
        taxData.retainIss =
          z.enum(["sim", "nao"]).parse(field("retention")) === "sim";
        for (const key of taxFields) {
          if (!field(key) && key === "iss")
            throw new FiscalError("Informe o percentual de ISS do serviço.");
          if (field(key))
            taxData[key] = z.coerce
              .number()
              .min(0)
              .max(100)
              .parse(field(key).replace(",", "."));
        }
      }
      const c = config.parse({
        provider: field("provider"),
        environment: field("environment"),
        automatic: form.has("automatic"),
        code: field("code"),
        service: field("service"),
        useId: form.has("useId"),
        taxes: field("provider") === "asaas" ? taxData : {},
      });
      if (c.environment === "production" && !form.has("confirm"))
        throw new FiscalError(
          "Confirme o uso de produção para ativar emissões reais.",
        );
      await saveSettings(
        org,
        c,
        c.provider === "notaas" ? z.string().max(500).parse(field("key")) : "",
      );
      if (preparing) query += "&acao=nova";
    } else if (action === "manual" || action === "charge") {
      const c = await settings(org);
      if (
        !c ||
        c.environment !== field("environment") ||
        c.provider !== field("provider")
      )
        throw new FiscalError(
          "Revise a configuração fiscal e recarregue a página.",
        );
      const input =
        action === "charge"
          ? (await receivedCharges(org, c.environment, field("charge")))[0]
          : {
              contactId: z.string().min(1).max(190).parse(field("contact")),
              description: z
                .string()
                .min(2)
                .max(1500)
                .parse(field("description")),
              amount: Math.round(
                z.coerce
                  .number()
                  .positive()
                  .max(20000000)
                  .parse(field("amount").replace(",", ".")) * 100,
              ),
              paymentId: "manual:" + z.uuid().parse(field("request")),
            };
      if (!input) throw new FiscalError("Cobrança indisponível.");
      const created = await draft(org, { ...input, environment: c.environment }, c);
      if (!created) throw new FiscalError("Já existe uma nota para esta referência.");
      invoiceId = created.id;
      query = "ok=rascunho";
    } else {
      const id = z.uuid().parse(field("id"));
      invoiceId = id;
      const operation = z
        .enum(["verify", "status", "cancel", "issue", "refresh"])
        .parse(action);
      if (
        (operation === "cancel" || operation === "issue") &&
        !form.has("confirm")
      )
        throw new FiscalError("Confirme a operação.");
      if (operation === "refresh") {
        const c = await settings(org);
        if (!c)
          throw new FiscalError("Configure o emissor antes de continuar.");
        const [updated] =
          await pg`update fiscal_invoice set config=${JSON.stringify(config.parse(c))}::text::jsonb,reason=null where organization_id=${org} and id=${id} and environment=${c.environment} and provider=${c.provider} and state='review' returning id`;
        if (!updated)
          throw new FiscalError(
            "O provedor e o ambiente do rascunho devem corresponder à configuração ativa.",
          );
      } else {
        await operate(org, id, operation, field("reason"));
        query = operation === "verify" ? "ok=verificado" : "ok=processado";
      }
    }
  } catch (error) {
    const message =
      error instanceof FiscalError || error instanceof BillingError
        ? error.message
        : "Não foi possível concluir. Confira os campos e consulte o histórico antes de repetir.";
    query = "erro=" + encodeURIComponent(message);
    if (action === "config") query += preparing ? "&acao=nova" : "&acao=configurar";
    if (action === "manual" || action === "charge") query += "&acao=nova";
  }
  if (invoiceId) query += "&nota=" + invoiceId;
  revalidatePath("/notas-fiscais");
  redirect("/notas-fiscais?" + query);
}
