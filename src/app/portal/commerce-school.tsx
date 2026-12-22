"use client";
import { useState, useEffect } from "react";
import { amount, cycleLabels } from "@/lib/commerce";
import { ShoppingBag } from "lucide-react";
type Data = {
  brand: null | {
    name: string;
    headline: string;
    accent: string;
    banner: string;
  };
  offers: {
    id: string;
    revision: string;
    titles: string[];
    cycle: keyof typeof cycleLabels;
    name: string;
    price: number;
    setup: number;
    term: number;
  }[];
};
const url = "/portal/api/cursos/commerce";
function useSchool() {
  const [data, set] = useState<Data | null>();
  useEffect(() => {
    let live = true;
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw Error();
        const d = await r.json();
        if (live) set(d);
      })
      .catch(() => {
        if (live) set(null);
      });
    return () => {
      live = false;
    };
  }, []);
  return data;
}
export function CommerceBrand() {
  const b = useSchool()?.brand;
  return !b || !(b.name || b.headline || b.banner) ? null : (
    <section
      className="ac-box ac-stack"
      style={{ borderLeft: "5px solid " + b.accent }}
    >
      {b.banner && (
        <div
          role="img"
          aria-label="Banner da escola"
          style={{
            height: "clamp(110px,17vw,230px)",
            borderRadius: 14,
            backgroundImage: "url(" + JSON.stringify(b.banner) + ")",
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
      )}
      {b.name && <h2>{b.name}</h2>}
      {b.headline && <p>{b.headline}</p>}
    </section>
  );
}
export function CommerceShop() {
  const data = useSchool();
  const [busy, wait] = useState(false),
    [error, msg] = useState({ id: "", text: "" });
  if (data === null)
    return <p role="alert">Não foi possível consultar as ofertas.</p>;
  if (!data?.offers.length) return null;
  return (
    <section className="ac-stack">
      <h2>
        <ShoppingBag size={20} />
        Contratar treinamentos
      </h2>
      <div className="portal-plans">
        {data.offers.map((p) => (
          <form
            key={p.id}
            className="ac-box ac-stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy) return;
              const coupon = new FormData(e.currentTarget).get("coupon");
              wait(true);
              try {
                const r = await fetch(url, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    plan: p.id,
                    revision: p.revision,
                    coupon,
                    price: p.price,
                  }),
                });
                const d = await r.json();
                if (!r.ok) {
                  msg({
                    id: p.id,
                    text:
                      typeof d.error === "string"
                        ? d.error
                        : "Confira os dados da contratação.",
                  });
                  return;
                }
                location.assign(
                  "/portal?guia=contratos&contrato=" + encodeURIComponent(d.id),
                );
              } catch {
                msg({
                  id: p.id,
                  text: "Confira seus contratos antes de tentar novamente.",
                });
              } finally {
                wait(false);
              }
            }}
          >
            <strong>{p.name}</strong>
            <span>{p.titles.join(" · ")}</span>
            <strong>
              {amount(p.price)} · {cycleLabels[p.cycle]}
            </strong>
            <small>
              Vigência de {p.term} {p.term === 1 ? "mês" : "meses"}
              {p.setup ? " · Implantação " + amount(p.setup) : ""}. Acesso após
              aceite e pagamento confirmado.
            </small>
            <label>
              Cupom opcional
              <input
                name="coupon"
                placeholder="Código de desconto"
                maxLength={32}
              />
            </label>
            <small>O valor final aparece no contrato antes de assinar.</small>
            {error.id === p.id && <p role="alert">{error.text}</p>}
            <button className="portal-button" disabled={busy}>
              Gerar contrato para revisão
            </button>
          </form>
        ))}
      </div>
    </section>
  );
}
