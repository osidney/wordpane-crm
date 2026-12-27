import { useState } from "react";
import { ChartNoAxesCombined, History, Network } from "lucide-react";
import type { FormInsights, InsightRow } from "@/server/forms/insights";

function percent(rate: number | null) {
  return rate == null ? "—" : rate.toLocaleString("pt-BR",{style:"percent", maximumFractionDigits:1});
}

function Breakdown({rows, title, sales}: {rows: InsightRow[]; title: string; sales: boolean}) {
  return (
    <div className="wf-breakdown">
      <table aria-label={title}>
        <thead><tr>
          <th scope="col">{title}</th>
          <th scope="col">Visitas</th>
          <th scope="col">Respostas</th>
          <th scope="col">Conversão</th>
          {sales && <>
            <th scope="col">Negociações</th>
            <th scope="col">Ganhas</th>
            <th scope="col">Valor ganho</th>
          </>}
        </tr></thead>
        <tbody>{rows.map(row => <tr key={row.label}>
          <th scope="row">{row.label}</th>
          <td data-label="Visitas">{row.views.toLocaleString("pt-BR")}</td>
          <td data-label="Respostas">{row.answers.toLocaleString("pt-BR")}
            {row.external > 0 && <small>{row.external} via integração</small>}
          </td>
          <td data-label="Conversão"><strong>{percent(row.conversion)}</strong>
            {row.conversion != null && <div className="wf-rate" aria-hidden><span style={{width: Math.min(row.conversion*100,100)+"%"}} /></div>}
          </td>
          {sales && <>
            <td data-label="Negociações">{row.linked.toLocaleString("pt-BR")}</td>
            <td data-label="Ganhas">{row.won.toLocaleString("pt-BR")}</td>
            <td data-label="Valor ganho">{row.amounts.join(" / ") || "—"}</td>
          </>}
        </tr>)}</tbody>
      </table>
    </div>
  );
}
export function FormResults({data, sales, compare}: {
  data: FormInsights;
  sales: boolean;
  compare?: () => void;
}) {
  const { totals, sources, versionsBySource = [] } = data;
  const [source, select] = useState("");
  const selected = versionsBySource.find(item => item.source === source);
  const versions = selected?.versions ?? data.versions;
  return (
    <div className="wf-stack wf-results">
      {sales && (
        <div className="wf-sales">
          <div><small>Negociações vinculadas</small><strong>{totals.linked.toLocaleString("pt-BR")}</strong></div>
          <div><small>Vendas ganhas</small><strong>{totals.won.toLocaleString("pt-BR")}</strong></div>
          <div><small>Valor das vendas</small><strong>{totals.amounts.join(" / ") || "—"}</strong></div>
        </div>
      )}
      <div className="wf-row"><Network aria-hidden /><h2>Conversão por origem</h2></div>
      {sources?.length ? <Breakdown rows={sources} title="Origem" sales={sales} /> :
        <p>Quando seu formulário receber visitas ou respostas, os canais aparecerão aqui.</p>}
      <p>O canal é estimado pelos parâmetros do link. Use, por exemplo, <code>?utm_source=instagram</code>. A conversão divide as respostas de formulários visuais pelas visitas registradas. Envios por integração não entram na taxa.</p>
      {sales && <p>Cada negócio é atribuído à primeira resposta vinculada no CRM. Uma venda conta enquanto estiver em uma etapa ganha. Os valores conhecidos são somados por moeda.</p>}
      {compare && <>
        <div className="wf-row">
          <ChartNoAxesCombined aria-hidden /><h2 className="grow">Desempenho por versão</h2>
          <select className="wf-version-source" aria-label="Origem do tráfego por versão"
            value={selected?.source ?? ""} onChange={event => select(event.target.value)}>
            <option value="">Todas as origens</option>
            {versionsBySource.map(item => <option key={item.source} value={item.source}>{item.source}</option>)}
          </select>
          <button type="button" onClick={compare}><History aria-hidden />Comparar versões</button>
        </div>
        <span role="status" className="sr-only">Desempenho por versão · {selected?.source ?? "Todas as origens"}</span>
        {versions?.length ? <Breakdown rows={versions} title="Versão" sales={sales} /> : <p>Publique o formulário para acompanhar as versões.</p>}
        <p>Os totais são acumulados por versão. Visitas e envios anteriores ao histórico ficam separados. Períodos de exposição e origens diferentes podem influenciar o resultado.</p>
      </>}
    </div>
  );
}
