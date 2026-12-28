"use client";
import { useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Notice } from "./common";

export function ProspectExport({ ids, listId }:{ ids?:string[]; listId?:string }) {
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const enabled = ids ? ids.length>0 && ids.length<=100 && !listId : !!listId;
  async function download(format:"csv"|"xlsx") {
    if (!enabled || busy) return;
    setError("");
    setBusy(true);
    try {
      const res=await fetch("/api/prospecting/export",{
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ ids,listId,format }), cache:"no-store",
      });
      if (!res.ok || !res.headers.get("content-disposition")?.startsWith("attachment")) {
        const body=await res.json().catch(()=>null);
        throw new Error(body?.error?.message || "Não foi possível exportar as empresas. Atualize a página e tente novamente.");
      }
      const url=URL.createObjectURL(await res.blob());
      const link=document.createElement("a");
      link.href=url;
      link.download="prospeccao."+format;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000);
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao exportar.");
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Button type="button" size="sm" variant="outline" disabled={!enabled || busy}
      title={ids && ids.length>100 ? "Selecione até 100 empresas" : undefined}
      onClick={()=>{setError("");setOpen(true);}}><Download size={14}/> Exportar</Button>
    {open && <CrmDialog icon={Download} compact busy={busy} title="Exportar empresas"
      description={ids ? "Empresas selecionadas · "+ids.length : "Lista completa · até 5.000 empresas"} onClose={()=>setOpen(false)}>
      <div className="grid gap-3">
        <p className="text-sm">A planilha inclui dados comerciais, meios de contato, serviços, etiquetas e fontes.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" disabled={busy || !enabled} onClick={()=>download("xlsx")}>
            <FileSpreadsheet size={16}/> Excel (.xlsx)
          </Button>
          <Button type="button" variant="outline" disabled={busy || !enabled} onClick={()=>download("csv")}>
            <FileText size={16}/> CSV (.csv)
          </Button>
        </div>
        {busy && <p role="status" className="text-sm">Preparando planilha…</p>}
        <Notice error message={error}/>
      </div>
    </CrmDialog>}
  </>;
}
