"use client";
import { useState } from "react";
import { FileSpreadsheet, Download } from "lucide-react";
import type { MarketingReport } from "@/lib/marketing";
import { conversionAudit } from "@/lib/marketing-audit";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import s from "./marketing.module.css";

export function ConversionAudit({ data }: { data: MarketingReport }) {
  const [review, setReview] = useState<MarketingReport | null>(null);
  const report = conversionAudit(data);
  function download() {
    if (!report || review !== data) return;
    const link = document.createElement("a");
    const url = URL.createObjectURL(
      new Blob([report.csv], { type: "text/csv;charset=utf-8" }),
    );
    link.href = url;
    link.download = "conversoes-" + data.start + "-" + data.end + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    setReview(null);
  }
  return (
    <section className={s.card}>
      <div className={s.between}>
        <div>
          <h3>Auditoria de conversões</h3>
          <p>
            {report
              ? "Resumo por campanha com leads atribuídos no período. Sem dados dos contatos."
              : data.campaigns.some((c) => c.leads > 0)
                ? "Confira os identificadores e as métricas antes de exportar."
                : "Nenhuma campanha com leads atribuídos neste período."}
          </p>
        </div>
        {report && (
          <Button variant="outline" onClick={() => setReview(data)}>
            <FileSpreadsheet size={16} />
            Revisar exportação
          </Button>
        )}
      </div>
      {report && review === data && (
        <CrmDialog
          wide
          title="Revisar conversões"
          icon={FileSpreadsheet}
          onClose={() => setReview(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setReview(null)}>
                Cancelar
              </Button>
              <Button onClick={download}>
                <Download size={16} />
                Confirmar e baixar CSV
              </Button>
            </>
          }
        >
          <div className={s.form}>
            <p>
              De {data.start.split("-").reverse().join("/")} a{" "}
              {data.end.split("-").reverse().join("/")} · {data.currency}. Os
              resultados incluem as vendas registradas até agora dos leads
              captados no período. A lista exclui vínculos incertos.
            </p>
            <p>
              O valor ganho soma apenas valores informados. Recebimentos
              vinculados do Asaas estão disponíveis em reais. Nenhum evento será
              enviado às plataformas.
            </p>
            {report.rows.map((row) => (
              <div className={s.note} key={JSON.stringify(row.slice(2, 5))}>
                <h3>
                  {row[2]} · Conta {row[3]?.slice(3)} · Campanha{" "}
                  {row[4]?.slice(3)}
                </h3>
                <dl>
                  {row.slice(6).map((value, i) => (
                    <div className={s.between} key={i}>
                      <dt>{report.headers[i + 6]}</dt>
                      <dd>{value || "Indisponível"}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </CrmDialog>
      )}
    </section>
  );
}
