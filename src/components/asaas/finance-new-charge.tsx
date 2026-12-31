"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Landmark, ChevronRight, ReceiptText, Search } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import type { BillingView } from "@/server/asaas/charges";
import { formatBRL } from "@/server/asaas/types";
import { BillingPanel } from "./billing-panel";
import s from "./finance.module.css";

type Deal = {
  id: string;
  name: string | null;
  title: string | null;
  service: string | null;
  phone: string | null;
  amount: number | null;
  currency: string | null;
};

export function NewCharge({ onClose, onUpdated, inter }: { inter?: boolean; onClose: () => void; onUpdated: () => void }) {
  const [query, setQuery] = useState("");
  const [deal, setDeal] = useState<Deal>();
  const [page, setPage] = useState<{ rows?: Deal[]; view?: BillingView; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        const path = deal
          ? "/api/asaas/leads/" + encodeURIComponent(deal.id)
          : "/api/asaas/negociacoes?q=" + encodeURIComponent(query);
        try {
          const res = await fetch(path, { signal: controller.signal, cache: "no-store" });
          const body = await res.json();
          if (!res.ok) throw Error(body.error?.message || "Não foi possível abrir a cobrança.");
          if (!controller.signal.aborted) setPage(deal ? { view: body } : { rows: body.rows });
        } catch (e) {
          if (!controller.signal.aborted)
            setPage({ error: e instanceof Error ? e.message : "Falha ao consultar a negociação." });
        }
      },
      deal || !query ? 0 : 250,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, deal]);

  return (
    <CrmDialog
      icon={ReceiptText}
      title="Nova cobrança"
      onClose={onClose}
      wide
      description={
        deal
          ? [deal.name, deal.title || deal.service].filter(Boolean).join(" · ")
          : inter ? "Selecione o provedor e confira os dados antes de emitir." : "Escolha a negociação do cliente para preparar uma cobrança no WhatsApp."
      }
    >
      {!deal ? (
        <>
          {inter && (
            <div className={s.provider} aria-label="Provedor da cobrança" role="group">
              <span aria-current="true"><ReceiptText size={18} aria-hidden /><span><b>Asaas</b><small>Por negociação</small></span></span>
              <Link href="/banco-inter?nova=1"><Landmark size={18} aria-hidden /><span><b>Banco Inter</b><small>Boleto com Pix</small></span><ChevronRight size={16} aria-hidden /></Link>
            </div>
          )}
          <label className={s.lookup}>
            <Search size={16} aria-hidden />
            <input
              data-dialog-autofocus
              aria-label="Buscar negociação"
              placeholder="Cliente, telefone ou serviço"
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage({});
              }}
            />
          </label>
          {page.rows?.map((item) => (
            <button
              key={item.id}
              type="button"
              className={s.due}
              onClick={() => {
                setDeal(item);
                setPage({});
              }}
            >
              <span className={s.person}>
                <b>{item.name || item.phone || "Contato"}</b>
                <small>
                  {[item.title || item.service || "Negociação principal", item.phone]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {item.amount != null && item.currency === "BRL" && <b>{formatBRL(item.amount)}</b>}
              <ChevronRight size={16} aria-hidden />
            </button>
          ))}
          {page.rows?.length === 0 && (
            <p className={s.empty}>
              Nenhuma negociação de WhatsApp encontrada. Confira o contato e o serviço no funil de
              vendas.
            </p>
          )}
        </>
      ) : (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPage({});
              setDeal(undefined);
            }}
          >
            Trocar negociação
          </Button>
          {page.view && (
            <BillingPanel
              key={deal.id}
              leadId={deal.id}
              initial={page.view}
              inConversation
              onUpdated={onUpdated}
            />
          )}
        </>
      )}
      {page.error ? (
        <p role="alert" className={s.empty}>
          {page.error}
        </p>
      ) : (
        !page.rows &&
        !page.view && (
          <p role="status" className={s.empty}>
            Carregando…
          </p>
        )
      )}
    </CrmDialog>
  );
}
