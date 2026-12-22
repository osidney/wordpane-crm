"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { Campaign } from "@/lib/marketing";
import {
  reviewCampaign,
  confirmCampaign,
} from "@/server/marketing/campaign-control";
import s from "./marketing.module.css";
export function CampaignControl({ campaign }: { campaign: Campaign }) {
  return ["meta", "google", "tiktok", "x"].includes(campaign.provider) &&
    campaign.id !== "ungrouped" ? (
    <Control
      campaign={campaign}
      key={JSON.stringify([campaign.provider, campaign.accountId, campaign.id])}
    />
  ) : null;
}
function Control({ campaign: c }: { campaign: Campaign }) {
  const [busy, setBusy] = useState(false),
    [amount, setAmount] = useState(""),
    [message, setMessage] = useState(""),
    [draft, setDraft] = useState<{ ticket: string; summary: string }>();
  async function run(operation: "paused" | "active" | "daily" | "confirm") {
    setBusy(true);
    setMessage("");
    try {
      if (operation === "confirm" && draft) {
        const r = await confirmCampaign(draft.ticket, true);
        setMessage(r.error || r.message || "");
        setDraft(undefined);
      } else {
        const r = await reviewCampaign({
          account: c.accountId,
          provider: c.provider,
          campaign: c.id,
          operation,
          amount: operation === "daily" ? Number(amount) : undefined,
        });
        if (r.ticket && r.summary)
          setDraft({ ticket: r.ticket, summary: r.summary });
        else setMessage(r.error || "");
      }
    } catch {
      setMessage("Confira a campanha na plataforma antes de tentar novamente.");
      setDraft(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className={s.callout}>
      <summary>Gerenciar campanha na Zernio</summary>
      {draft ? (
        <>
          <p>{draft.summary}</p>
          <p>
            A alteração afeta a campanha real e pode gerar gastos. A confirmação
            expira em 2 minutos.
          </p>
          <div className={s.row}>
            <Button
              disabled={busy}
              variant="outline"
              onClick={() => setDraft(undefined)}
            >
              Cancelar
            </Button>
            <Button disabled={busy} onClick={() => run("confirm")}>
              Confirmar alteração
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className={s.row}>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run("paused")}
            >
              Revisar pausa
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => run("active")}
            >
              Revisar retomada
            </Button>
          </div>
          {c.provider === "google" && (
            <div className={s.row}>
              <label>
                Orçamento diário em unidades inteiras
                <input
                  type="number"
                  step="1"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              <Button
                variant="outline"
                disabled={
                  busy ||
                  !Number.isSafeInteger(Number(amount)) ||
                  Number(amount) < 1
                }
                onClick={() => run("daily")}
              >
                Revisar orçamento
              </Button>
            </div>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </details>
  );
}
