"use client";
import { useEffect, useState } from "react";
import {completeLinked} from "./complete-linked";
import { Button } from "@/components/ui/button";
import type { PreviewRow } from "@/lib/fence-import";
const labels = {
  create: "Criar e vincular",
  link: "Vincular contato",
  existing: "Completar contato já vinculado",
  review: "Revisão necessária",
};
const url = "/api/settings/clientfence/import";
export function ImportPortal() {
  const [accounts, setAccounts] = useState<{ key: string; name: string }[]>([]),
    [account, setAccount] = useState(""),
    [status, setStatus] = useState("active"),
    [preview, setPreview] = useState<{
      token: string;
      rows: PreviewRow[];
    } | null>(null),
    [ids, setIds] = useState<Set<number>>(new Set()),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    fetch(url, { signal: ac.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        setAccounts(d.channels);
        if (d.channels.length === 1) setAccount(d.channels[0].key);
      })
      .catch(() => {
        if (!ac.signal.aborted) setNotice("Falha ao consultar os canais.");
      });
    return () => ac.abort();
  }, []);
  async function run(apply = false) {
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          account,
          status,
          ...(apply && preview
            ? { confirm: { token: preview.token, ids: [...ids] } }
            : {}),
        }),
      });
      const d = await r.json();
      if (!r.ok) throw Error(d.error?.message ?? "Falha na importação.");
      if (apply) {
        setPreview(null);
        const result = await completeLinked(setNotice,d);
        setNotice(
          d.created +
            " contato(s) criado(s), " +
            d.linked +
            " vínculo(s) gravado(s). " + result
        );
      } else {
        setPreview(d);
        setIds(
          new Set(
            d.rows
              .filter(
                (r: PreviewRow) => r.action === "create" || r.action === "link"
              )
              .map((r: PreviewRow) => r.id)
          )
        );
      }
    } catch (e) {
      setPreview(null);
      setNotice(e instanceof Error ? e.message : "Falha na importação.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-3 border-t pt-4">
      <h2 className="font-semibold">Importar contatos da Área de clientes</h2>
      <p className="text-sm">Importe clientes para o canal escolhido ou complete apenas os dados que faltam nos contatos já vinculados de todos os canais.</p>
      <Button type="button" variant="outline" disabled={busy} onClick={async () => {
        setBusy(true);setNotice("");
        try {setNotice(await completeLinked(setNotice));}
        catch(e){setNotice(e instanceof Error?e.message:"Falha ao completar os cadastros.");}
        finally{setBusy(false);}
      }}>Completar cadastros já vinculados</Button>
      <label className="block text-sm">
        Canal de WhatsApp
        <select
          disabled={busy}
          className="mt-1 block w-full rounded border bg-background p-2"
          value={account}
          onChange={(e) => {
            setPreview(null);
            setAccount(e.target.value);
          }}
        >
          <option value="">Selecione um número conectado</option>
          {accounts.map((a) => (
            <option key={a.key} value={a.key}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        Clientes
        <select
          disabled={busy}
          className="mt-1 block w-full rounded border bg-background p-2"
          value={status}
          onChange={(e) => {
            setPreview(null);
            setStatus(e.target.value);
          }}
        >
          {Object.entries({
            active: "Ativos",
            inactive: "Inativos",
            suspended: "Suspensos",
            canceled: "Cancelados",
            all: "Todos",
          }).map(([k, v]) => (
            <option value={k} key={k}>
              {v}
            </option>
          ))}
        </select>
      </label>
      <Button
        variant="outline"
        disabled={busy || !account}
        onClick={() => run()}
      >
        Gerar prévia
      </Button>
      {preview && (
        <>
          <p>{preview.rows.length} cadastro(s) encontrado(s).</p>
          <div className="max-h-80 overflow-auto divide-y">
            {preview.rows.map((r) => (
              <label key={r.id} className="flex gap-2 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={ids.has(r.id)}
                  disabled={
                    busy || r.action === "review"
                  }
                  onChange={() =>
                    setIds((prev) => {
                      const next = new Set(prev);
                      if (next.has(r.id)) next.delete(r.id);
                      else next.add(r.id);
                      return next;
                    })
                  }
                />
                <span>
                  {r.name || "Sem nome"} · #{r.id} {r.phone}
                  <br />
                  {labels[r.action]} {r.reason && "· " + r.reason}
                </span>
              </label>
            ))}
          </div>
          <Button disabled={busy || !ids.size} onClick={() => run(true)}>
            Confirmar importação ({ids.size})
          </Button>
        </>
      )}
      <p role="status">{notice || (busy ? "Processando…" : "")}</p>
    </section>
  );
}
