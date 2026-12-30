"use client";
import { useState } from "react";
import Image from "next/image";
import { Building2, Check, Globe, X } from "lucide-react";
import { ChannelBadge } from "@/components/channel-badge";
import {
  sourceFilters,
  sourceGroups,
  sourceHints,
  sources,
  type ProspectSource,
  type SourceFilters,
} from "@/lib/prospect-source-options";
import { Field } from "./common";
import s from "./prospecting.module.css";
import a from "./approach.module.css";
import v from "./source-picker.module.css";

// Os logotipos horizontais e o ícone do iFood (com margem interna) precisam
// de larguras diferentes para manter a mesma escala visual nos cartões.
const sourceMarks = {
  maps: ["maps.svg", 23],
  bing: ["bing.svg", 23],
  linkedin: ["linkedin.svg", 20],
  linkedin_jobs: ["linkedin.svg", 20],
  facebook: ["facebook.svg", 20],
  youtube: ["youtube.svg", 22],
  pinterest: ["pinterest.svg", 20],
  ifood: ["ifood.png", 32],
  mercadolivre: ["mercadolivre.svg", 25],
  olx: ["olx.svg", 25],
  meta_ads: ["meta.svg", 24],
} as const;

function SourceIcon({ source }: { source: ProspectSource }) {
  if (source === "cnpj") return <Building2 size={21} />;
  if (source === "website") return <Globe size={21} />;
  if (
    source === "instagram" ||
    source === "tiktok" ||
    source === "threads" ||
    source === "x" ||
    source === "reddit"
  ) {
    return <ChannelBadge channel={source} className="size-5" />;
  }
  const [file, size] = sourceMarks[source];
  return (
    <Image
      src={`/prospecting/${file}`}
      width={size}
      height={size}
      alt=""
      unoptimized
      className={v.sourceMark}
    />
  );
}

export function readSourceFilters(form: FormData): SourceFilters {
  const filters: Record<string, string> = {};
  for (const key of [...Object.keys(sourceFilters), "cnae"]) {
    const value = form.get("filter." + key);
    if (typeof value === "string" && value) filters[key] = value;
  }
  return filters;
}

export function SearchSources({
  selected,
  enrichSites,
  toggle,
}: {
  selected: ProspectSource[];
  enrichSites: boolean;
  toggle: (key: ProspectSource) => void;
}) {
  const [group, setGroup] = useState<keyof typeof sourceGroups>("Empresas");
  const [options, setOptions] = useState<Record<string, string>>({});
  const visible: readonly ProspectSource[] = sourceGroups[group];
  const otherSelections = selected.filter((key) => !visible.includes(key));
  const mapsOnly = selected.length === 1 && selected[0] === "maps";
  const fields = Object.entries(sourceFilters).filter(([, [source]]) => selected.includes(source));
  const comments =
    (selected.includes("instagram") && options.instagram === "comments") ||
    (selected.includes("youtube") && options.youtube === "comments");
  const supportsUrls = selected.some(
    (k) =>
      (k === "website" && !enrichSites) ||
      ["linkedin", "instagram", "tiktok", "facebook", "youtube"].includes(k),
  );
  const [showUrls, setShowUrls] = useState(false);

  return (
    <fieldset className={v.sourceField} aria-label="Fontes da pesquisa">
      <div className={v.groupTabs} role="group" aria-label="Categoria de fontes">
        {(Object.keys(sourceGroups) as (keyof typeof sourceGroups)[]).map((k) => (
          <button key={k} type="button" onClick={() => setGroup(k)} aria-pressed={group === k}>
            {k} <span>{sourceGroups[k].length}</span>
          </button>
        ))}
      </div>
      <div className={v.sources} role="group" aria-label={group}>
        {visible.map((key) => (
          <button
            type="button"
            key={key}
            disabled={enrichSites && key === "website"}
            aria-pressed={selected.includes(key)}
            onClick={() => toggle(key)}
          >
            <span className={v.sourceIcon} aria-hidden="true">
              <SourceIcon source={key} />
            </span>
            <span className={v.sourceName}>
              {sources[key]}
              <small>
                {enrichSites && key === "website" ? "Incluído no enriquecimento" : sourceHints[key]}
              </small>
            </span>
            <span className={v.check} aria-hidden="true">
              {selected.includes(key) && <Check size={13} strokeWidth={3} />}
            </span>
          </button>
        ))}
      </div>
      {otherSelections.length > 0 && (
        <div className={v.picked}>
          <span>Outras categorias</span>
          {otherSelections.map((key) => {
            const locked = enrichSites && key === "website";
            return (
              <button
                key={key}
                type="button"
                disabled={locked}
                onClick={() => toggle(key)}
                aria-label={locked ? "Sites incluídos para enriquecimento" : "Remover " + sources[key]}
              >
                {sources[key]}
                {locked ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
      {!selected.length && <p className={s.meta}>Selecione uma fonte para começar.</p>}
      {!!fields.length && (
        <div className={v.filters}>
          {selected.includes("cnpj") && (
            <Field label="CNPJ · código CNAE (opcional)">
              <input
                name="filter.cnae"
                inputMode="numeric"
                pattern="[0-9]{2,7}"
                maxLength={7}
                placeholder="Use o termo ou informe 2 a 7 dígitos"
              />
            </Field>
          )}
          {fields.map(([key, [, label, choices]]) => (
            <Field
              label={mapsOnly ? (key === "mapsSite" ? "Presença de site" : "Nota mínima") : label}
              key={key}
            >
              <select
                name={"filter." + key}
                value={options[key] ?? ""}
                onChange={(e) => setOptions({ ...options, [key]: e.target.value })}
              >
                {Object.entries(choices).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
      )}
      {selected.includes("cnpj") && (
        <p className={s.meta}>
          Busca apenas CNPJs ativos, por atividade ou código CNAE. Para filtrar por cidade, informe
          também a UF.
        </p>
      )}
      {selected.includes("olx") && (
        <p className={s.meta}>A OLX pesquisa vendedores profissionais em toda a UF informada.</p>
      )}
      {selected.includes("mercadolivre") && (
        <p className={s.meta}>
          O Mercado Livre pesquisa em todo o Brasil. Apenas anúncios com vendedor identificado
          entram na lista.
        </p>
      )}
      {selected.includes("meta_ads") && (
        <p className={s.meta}>
          A busca cobre anúncios ativos da Meta no Brasil, independentemente da cidade.
        </p>
      )}
      {selected.includes("ifood") && (
        <p className={s.meta}>Para o iFood, digite a cidade ou endereço no campo de região.</p>
      )}
      {((selected.includes("instagram") && ["posts", "reels"].includes(options.instagram || "")) ||
        (selected.includes("tiktok") && options.tiktok === "hashtags")) && (
        <p className={s.meta}>
          Use uma hashtag sem espaços como termo de busca. A região não se aplica à hashtag.
        </p>
      )}
      {supportsUrls && (
        <details
          className={a.fold}
          open={comments || showUrls}
          onToggle={(e) => setShowUrls(e.currentTarget.open)}
        >
          <summary className="cursor-pointer text-sm text-brand-ink">
            {comments
              ? "Links das publicações para consultar comentários"
              : "Pesquisar URLs específicas"}
          </summary>
          <Field label="URLs públicas, uma por linha">
            <textarea name="urls" rows={2} required={comments} placeholder="https://…" />
          </Field>
          <p className={s.meta}>
            {comments
              ? "Inclua ao menos um link de post ou reel do Instagram ou vídeo do YouTube para cada rede em modo de comentários."
              : "Use sites ou perfis das redes selecionadas. Os links substituem a pesquisa por termo na respectiva fonte."}
          </p>
        </details>
      )}
    </fieldset>
  );
}
