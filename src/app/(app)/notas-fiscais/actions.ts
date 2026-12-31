"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readIssuer } from "@/server/fiscal/national-config";
import {
  saveNational,
  removeCertificate,
} from "@/server/fiscal/national-settings";
import { reviseDraft } from "@/server/fiscal/drafts";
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
  const owner = session.role === "owner";
  const actor = session.userId;
  let query = "ok=salvo";
  const action = field("action");
  const preparing = field("prepare") === "nova";
  const inter = z.uuid().safeParse(action === "charge" && field("charge").startsWith("inter:")
    ? field("charge").slice("inter:".length)
    : action === "config" && preparing ? field("inter") : "");
  let invoiceId = "";
  try {
    if (
      action === "removeCertificate" ||
      (action === "config" && field("provider") === "nacional")
    ) {
      if (!owner)
        throw new FiscalError(
          "Apenas o proprietário pode configurar o Emissor Nacional.",
        );
      if (action === "removeCertificate") {
        if (!form.has("confirm"))
          throw new FiscalError("Confirme a remoção do certificado.");
        await removeCertificate(org, actor);
        query = "ok=removido&acao=configurar";
      } else {
        const issuer = readIssuer(form);
        if (!issuer.success)
          throw new FiscalError(
            "Revise CNPJ, município, série, regime e dados fiscais do emitente.",
          );
        const c = config.safeParse({
          provider: "nacional",
          national: issuer.data,
          environment: field("environment"),
          automatic: form.has("automatic"),
          manualOnly: form.has("manualOnly"),
          service: field("service"),
          code: field("code"),
          taxes: {},
          useId: false,
        });
        if (!c.success)
          throw new FiscalError(
            "Confira o código nacional de seis dígitos, o serviço e o modo de emissão.",
          );
        await saveNational(org, c.data, form, actor);
        if (preparing) query += "&acao=nova";
      }
    } else if (action === "config") {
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
        owner,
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
      if (action === "charge" && !field("charge"))
        throw new FiscalError("Selecione a cobrança recebida.");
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
      const created = await draft(
        org,
        {
          ...input,
          environment: c.environment,
          competence:
            c.provider === "nacional"
              ? z.iso.date().parse(field("competence"))
              : undefined,
        },
        c,
        actor,
      );
      if (!created)
        throw new FiscalError("Já existe uma nota para esta referência.");
      invoiceId = created.id;
      query = "ok=rascunho";
    } else {
      const id = z.uuid().parse(field("id"));
      invoiceId = id;
      const operation = z
        .enum([
          "verify",
          "status",
          "cancel",
          "issue",
          "refresh",
          "discard",
          "replace",
        ])
        .parse(action);
      if (
        ["issue", "cancel", "replace", "discard"].includes(operation) &&
        !form.has("confirm")
      )
        throw new FiscalError("Confirme a operação.");
      if (
        operation === "refresh" ||
        operation === "replace" ||
        operation === "discard"
      ) {
        const replacement =
          operation === "replace"
            ? {
                amount: Math.round(
                  z.coerce
                    .number()
                    .min(0.01)
                    .max(20000000)
                    .parse(field("amount").replace(",", ".")) * 100,
                ),
                description: z
                  .string()
                  .min(2)
                  .max(1000)
                  .parse(field("description")),
                reason: z.string().min(15).max(255).parse(field("reason")),
              }
            : undefined;
        invoiceId = await reviseDraft(org, id, actor, operation, replacement);
        if (operation === "replace") query = "ok=rascunho";
      } else {
        await operate(org, id, operation, field("reason"), actor);
        query = operation === "verify" ? "ok=verificado" : "ok=processado";
      }
    }
  } catch (error) {
    const message =
      error instanceof FiscalError || error instanceof BillingError
        ? error.message
        : "Não foi possível concluir. Confira os campos e consulte o histórico antes de repetir.";
    query = "erro=" + encodeURIComponent(message);
    if (action === "config")
      query += preparing ? "&acao=nova" : "&acao=configurar";
    if (action === "manual" || action === "charge") query += "&acao=nova";
  }
  if (invoiceId) query += "&nota=" + invoiceId;
  if (inter.success && !invoiceId) query += "&inter=" + inter.data;
  revalidatePath("/notas-fiscais");
  if (inter.success || invoiceId) revalidatePath("/banco-inter");
  redirect("/notas-fiscais?" + query);
}
