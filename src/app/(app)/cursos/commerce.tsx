"use client";
import { useEffect, useState, type FormEvent } from "react";
import { Palette, ShoppingBag } from "lucide-react";
import { Panel, field, muted, row, stack, split } from "./shared";
import { Button } from "@/components/ui/button";
import { amount, cycleLabels } from "@/lib/commerce";
type Data = {
  enabled: boolean;
  brand: null | {
    name: string;
    headline: string;
    accent: string;
    banner: string;
  };
  courses: { id: string; title: string }[];
  plans: {
    id: string;
    name: string;
    cycle: keyof typeof cycleLabels;
    price: number;
    revision: string | null;
    enabled: boolean;
    courses: string[];
    coupon: string;
    percent: number;
    expires: string;
  }[];
};
const url = "/api/academy/commerce";
export function CommerceAdmin() {
  const [data, set] = useState<Data>(),
    [selected, select] = useState(""),
    [note, msg] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let live = true;
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (live) set(d);
      })
      .catch(() =>
        msg(
          "Para configurar a loja, verifique as permissões de gestão e financeiro.",
        ),
      );
    return () => {
      live = false;
    };
  }, []);
  const plan = data?.plans.find((p) => p.id === selected);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    const body = f.has("name")
      ? { action: "brand", ...Object.fromEntries(f) }
      : {
          action: "offer",
          plan: selected,
          revision: plan?.revision,
          enabled: f.has("enabled"),
          courses: f.getAll("courses"),
          coupon: f.get("coupon"),
          percent: Number(f.get("percent")),
          expires: f.get("expires") || null,
        };
    wait(true);
    msg("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok) {
        msg(
          typeof d.error === "string"
            ? d.error
            : "Revise os campos e selecione ao menos um curso.",
        );
        return;
      }
      set(d);
      msg("Configuração salva.");
    } catch {
      msg("Não foi possível salvar. Confira a conexão.");
    } finally {
      wait(false);
    }
  }
  if (!data) return <p role="status">{note || "Carregando loja…"}</p>;
  return (
    <div className={stack}>
      {note && (
        <p className="rounded-xl border bg-card p-3" role="status">
          {note}
        </p>
      )}
      <div className={split}>
        <Panel title="Cursos e pacotes" icon={ShoppingBag}>
          <p className={muted}>
            Use um plano dedicado de Serviços com contratação direta, ativação
            por pagamento e sem teste. O plano define preço, assinatura,
            contrato e emissão fiscal. A cobrança segue as regras do Financeiro.
          </p>
          {!data.enabled ? (
            <p>Ative Serviços e contratos em Configurações para vender.</p>
          ) : !data.plans.length ? (
            <p>Cadastre um plano em Serviços para começar.</p>
          ) : (
            <>
              <label>
                Plano de venda
                <select
                  className={field}
                  value={selected}
                  onChange={(e) => {
                    select(e.target.value);
                    msg("");
                  }}
                  disabled={busy}
                >
                  <option value="">Escolha o plano</option>
                  {data.plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {amount(p.price)} · {cycleLabels[p.cycle]}
                      {p.enabled ? " · Na vitrine" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {plan && (
                <form
                  key={plan.id + plan.revision}
                  onSubmit={submit}
                  className={stack}
                >
                  <fieldset className="grid gap-2 rounded-xl border p-3">
                    <legend>Cursos incluídos</legend>
                    {data.courses.map((c) => (
                      <label key={c.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          name="courses"
                          value={c.id}
                          defaultChecked={plan.courses.includes(c.id)}
                        />
                        {c.title}
                      </label>
                    ))}
                    {!data.courses.length && (
                      <span>Publique seu primeiro curso no editor.</span>
                    )}
                  </fieldset>
                  <p className={muted}>
                    Após a primeira contratação, o pacote fica fixo. O cupom
                    reduz o preço de cada parcela, inclusive nas renovações. A
                    implantação mantém o valor integral.
                  </p>
                  <div className="grid gap-3 md:grid-cols-3">
                    <label>
                      Cupom opcional
                      <input
                        name="coupon"
                        placeholder="EXEMPLO10"
                        maxLength={32}
                        className={field}
                        defaultValue={plan.coupon || ""}
                      />
                    </label>
                    <label>
                      Desconto (%)
                      <input
                        name="percent"
                        type="number"
                        min={0}
                        max={99}
                        className={field}
                        defaultValue={plan.percent || 0}
                      />
                    </label>
                    <label>
                      Validade do cupom
                      <input
                        name="expires"
                        type="date"
                        className={field}
                        defaultValue={plan.expires || ""}
                      />
                    </label>
                  </div>
                  <div className={row}>
                    <label className="flex items-center gap-2">
                      <input
                        name="enabled"
                        type="checkbox"
                        defaultChecked={plan.enabled}
                      />
                      Exibir no catálogo de cursos
                    </label>
                    <Button type="submit" disabled={busy}>
                      Salvar oferta
                    </Button>
                  </div>
                  <p className={muted}>
                    Ocultar a oferta mantém os acessos e o catálogo de Serviços.
                    Para suspender novas vendas, despublique também o plano.
                  </p>
                </form>
              )}
            </>
          )}
        </Panel>
        <Panel title="Identidade da escola" icon={Palette}>
          <form className={stack} onSubmit={submit}>
            <label>
              Nome da escola
              <input
                name="name"
                maxLength={80}
                defaultValue={data.brand?.name}
                className={field}
              />
            </label>
            <label>
              Boas-vindas
              <textarea
                name="headline"
                maxLength={220}
                defaultValue={data.brand?.headline}
                className={field}
              />
            </label>
            <label>
              Banner HTTPS
              <input
                type="url"
                name="banner"
                defaultValue={data.brand?.banner}
                className={field}
              />
            </label>
            <label>
              Cor de destaque
              <input
                type="color"
                name="accent"
                defaultValue={data.brand?.accent || "#008044"}
                className="mt-1 block h-10 w-full cursor-pointer rounded-lg border"
              />
            </label>
            <Button type="submit" disabled={busy}>
              Salvar identidade
            </Button>
          </form>
        </Panel>
      </div>
    </div>
  );
}
