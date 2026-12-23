"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import {
  formats,
  styles,
  imageModels,
  type StudioOptions,
} from "@/lib/creative-studio";
import Image from "next/image";
import { useRef, useState } from "react";
import {
  CalendarPlus,
  ImagePlus,
  Palette,
  Sparkles,
  Upload,
  Plus,
  WandSparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { creativeAction } from "@/server/marketing/social-creative-actions";
import type { SocialBrand } from "@/server/marketing/social-creative-ai";
import type { SocialAsset } from "@/server/marketing/social-creative-assets";
import s from "./marketing.module.css";
import st from "./social-creative.module.css";

const templates = [
  "Livre",
  "Promoção",
  "Depoimento autorizado",
  "Novidade",
  "Dica prática",
  "Data comemorativa",
  "Apresentação de serviço",
];
const tabs = [
  ["Mídias", ImagePlus],
  ["Estúdio Criativo", Sparkles],
  ["Planejar", CalendarPlus],
  ["Marca e modelos", Palette],
] as const;
type Input = Parameters<typeof creativeAction>[0];
type ResponseData = Awaited<ReturnType<typeof creativeAction>>;
type Props = {
  keyId: string;
  accounts: string[];
  media: string;
  mediaType: "image" | "video";
  channels?: string[];
  onCaption: (text: string) => void;
  onMedia: (url: string, kind: "image" | "video") => void;
  onCarousel: (urls: string[]) => void;
  onRefresh: () => void;
};

export function SocialCreative({
  accounts,
  media,
  mediaType,
  channels = [],
  keyId,
  onCaption,
  onMedia,
  onCarousel,
  onRefresh,
}: Props) {
  const [tab, select] = useState(-1),
    [busy, setBusy] = useState(false),
    [notice, say] = useState(""),
    [error, warn] = useState("");
  const [config, update] = useState<SocialBrand>(),
    [configured, hasKey] = useState(false),
    [demo, simulate] = useState(false),
    [model, setModel] = useState("");
  const [token, setToken] = useState(""),
    [forget, clearKey] = useState(false),
    [dirty, mark] = useState(false);
  const [assets, list] = useState<SocialAsset[]>([]),
    [offset, skip] = useState(0),
    [more, next] = useState(false);
  const [brief, describe] = useState(""),
    [title, label] = useState(""),
    [prompt, scene] = useState(""),
    [caption, suggest] = useState(""),
    [image, preview] = useState<SocialAsset>();
  const [provider, setProvider] = useState<ResponseData["imageProvider"]>(),
    [format, setFormat] =
      useState<NonNullable<StudioOptions["format"]>>("square"),
    [style, setStyle] = useState<NonNullable<StudioOptions["style"]>>("custom"),
    [choice, choose] = useState(""),
    [slides, sequence] = useState<SocialAsset[]>([]);
  const imageSettings = useRef<HTMLHeadingElement>(null);
  const connection = config?.source === "crm" ? provider : config?.source;
  const models = imageModels.filter((m) => m.provider === connection);
  const selectedModel = models.find(
    (m) => m.id === (choice || config?.imageModel),
  );
  const options: StudioOptions = {
    format,
    style,
    model: choice || undefined,
    referenceId: config?.referenceId || undefined,
    slide: format === "carousel" ? Math.min(slides.length + 1, 10) : undefined,
  };
  const referenceButton = (a: SocialAsset) => {
    const active = config?.referenceId === a.id;
    return (
      <Button
        size="sm"
        type="button"
        variant={active ? "secondary" : "ghost"}
        aria-pressed={active}
        disabled={dirty}
        onClick={() =>
          void run({ action: "reference", id: active ? null : a.id })
        }
      >
        {active ? "Remover referência" : "Usar como referência da marca"}
      </Button>
    );
  };
  const slideButton = (a: SocialAsset) => {
    const index = slides.findIndex((item) => item.id === a.id);
    return (
      <Button
        type="button"
        size="sm"
        variant="outline"
        aria-pressed={index >= 0}
        disabled={index < 0 && slides.length >= 10}
        onClick={() => {
          if (index < 0) {
            sequence([...slides, a]);
            setFormat("carousel");
          } else sequence(slides.filter((item) => item.id !== a.id));
        }}
      >
        {index < 0 ? "Adicionar ao carrossel" : "Remover slide " + (index + 1)}
      </Button>
    );
  };
  const [template, setTemplate] = useState("Livre");
  const context = [template === "Livre" ? "" : template, ...new Set(channels)]
    .filter(Boolean)
    .join(" · ");
  const [count, size] = useState("6"),
    [interval, gap] = useState("3"),
    [start, schedule] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const reset = () => {
    warn("");
    say("");
  };
  const change = (v: Partial<SocialBrand>) => {
    mark(true);
    update((c) => (c ? { ...c, ...v } : c));
  };
  const load = (r: ResponseData, n: number) => {
    list(r.assets || []);
    next(!!r.more);
    skip(n);
    if (!config) {
      update(r.config);
      hasKey(!!r.configured);
      simulate(!!r.demo);
      setProvider(r.imageProvider);
      setModel(r.currentModel || "");
    }
  };
  async function run(q: Input) {
    if (busy) return;
    reset();
    setBusy(true);
    try {
      const r = await creativeAction(q);
      if (r.error) {
        warn(r.error);
        return;
      }
      if (q.action === "load") load(r, q.offset);
      if (q.action === "reference" && r.config) update(r.config);
      if (q.action === "settings") {
        choose("");
        update(r.config);
        mark(false);
        hasKey(!!r.configured);
        setToken("");
        clearKey(false);
      }
      if (q.action === "batch") onRefresh();
      if (r.suggestion) {
        label(r.suggestion.title);
        suggest(r.suggestion.caption);
        scene(r.suggestion.prompt);
        preview(undefined);
      }
      if (r.image) {
        preview(r.image);
        list((old) => [r.image!, ...old].slice(0, 12));
      }
      say(
        r.message ||
          (q.action === "reference"
            ? q.id
              ? "Referência da marca salva."
              : "Referência removida."
            : ""),
      );
    } catch {
      warn("Não foi possível concluir. Confira a conexão antes de repetir.");
    } finally {
      setBusy(false);
    }
  }
  async function upload(f: File) {
    reset();
    if (
      !["image/jpeg", "image/png", "image/webp", "video/mp4"].includes(
        f.type,
      ) ||
      f.size > 32 * 1024 * 1024
    ) {
      warn("Use JPG, PNG, WebP ou MP4 de até 32 MB.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        "/api/marketing/social-assets?name=" + encodeURIComponent(f.name),
        { method: "PUT", body: f },
      );
      if (!res.ok) throw Error();
      const asset = (await res.json()) as SocialAsset;
      const loaded = await creativeAction({ action: "load", offset: 0 }).catch(
        () => null,
      );
      if (loaded?.assets) load(loaded, 0);
      else list((old) => [asset, ...old].slice(0, 12));
      onMedia(asset.url, asset.kind);
      say("Arquivo salvo na biblioteca e adicionado ao editor.");
    } catch {
      warn("Não foi possível enviar o arquivo. Revise o tamanho e o formato.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  const dates = Array.from(
    { length: Math.max(0, Math.min(12, Number(count) || 0)) },
    (_, i) => {
      const d = new Date(start);
      d.setDate(d.getDate() + i * Number(interval));
      return d;
    },
  );
  const valid =
    dates.length > 0 &&
    Number(interval) > 0 &&
    !!start &&
    dates.every(
      (d) => Number.isFinite(d.valueOf()) && d.valueOf() > Date.now() + 60000,
    );
  const policy = demo
    ? "Simulação local, sem uso do provedor."
    : "O conteúdo informado será enviado ao provedor de IA e poderá gerar custos.";
  const field = (
    k:
      | "tone"
      | "name"
      | "audience"
      | "products"
      | "style"
      | "rules"
      | "textModel"
      | "imageModel",
    name: string,
    max: number,
    hint = "",
  ) => (
    <label>
      {name}
      {max > 300 ? (
        <textarea
          rows={2}
          maxLength={max}
          placeholder={hint}
          value={config?.[k] || ""}
          onChange={(e) => change({ [k]: e.target.value })}
        />
      ) : (
        <input
          placeholder={hint}
          value={config?.[k] || ""}
          maxLength={max}
          onChange={(e) => change({ [k]: e.target.value })}
        />
      )}
    </label>
  );
  return (
    <section
      className={st.wrap}
      aria-label="Ferramentas de criação"
      aria-busy={busy}
    >
      <div className={s.between}>
        <h3>Mídia</h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={st.ai}
          aria-expanded={tab === 1}
          aria-label="Estúdio Criativo"
          disabled={busy}
          onClick={() => {
            reset();
            select(tab === 1 ? -1 : 1);
            if (tab !== 1 && !config) void run({ action: "load", offset: 0 });
          }}
        >
          <WandSparkles size={15} /> Criar arte com IA
        </Button>
      </div>
      <div className={s.row}>
        {(media.startsWith("https://") ||
          (typeof window !== "undefined" &&
            media.startsWith(
              window.location.origin + "/api/marketing/social-assets?",
            ))) &&
          (mediaType === "video" ? (
            <video className={st.thumb} muted preload="metadata" src={media} />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className={st.thumb}
              src={media}
              alt="Imagem da publicação"
              referrerPolicy="no-referrer"
            />
          ))}
        <button
          type="button"
          className={st.importMedia}
          disabled={busy}
          onClick={() => file.current?.click()}
        >
          <Plus size={18} /> Importar
        </button>
        <input
          type="file"
          hidden
          ref={file}
          accept="image/jpeg,image/png,image/webp,video/mp4"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void upload(f);
          }}
        />

        <div className={st.tools}>
          <small>JPG, PNG, WebP ou MP4 · até 32 MB</small>
          <div className={s.row}>
            {tabs.map(([name, Icon], i) =>
              i === 1 ? null : (
                <Button
                  type="button"
                  key={name}
                  variant={tab === i ? "default" : "outline"}
                  size="sm"
                  aria-expanded={tab === i}
                  disabled={busy}
                  onClick={() => {
                    reset();
                    select(tab === i ? -1 : i);
                    if (tab !== i && (!config || i === 0))
                      void run({ action: "load", offset: 0 });
                  }}
                >
                  <Icon size={15} />
                  {name}
                </Button>
              ),
            )}
          </div>
        </div>
      </div>
      {tab >= 0 && config && (
        <fieldset className={st.panel} disabled={busy}>
          {tab === 0 && (
            <>
              <div className={s.row}>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => file.current?.click()}
                >
                  <Upload size={14} /> Enviar arquivo
                </Button>
              </div>
              <small>
                JPG, PNG, WebP ou MP4 de até 32 MB. Arquivos enviados e artes
                geradas ficam disponíveis por link público. Evite dados
                privados.
              </small>
              {assets.length === 0 ? (
                <p>A biblioteca ainda está vazia.</p>
              ) : (
                <div className={st.tiles}>
                  {assets.map((a) => (
                    <div className={st.tile} key={a.id}>
                      <button
                        type="button"
                        onClick={() => {
                          onMedia(a.url, a.kind);
                          say("Mídia adicionada ao editor.");
                        }}
                      >
                        {a.kind === "image" ? (
                          <Image
                            unoptimized
                            alt=""
                            loading="lazy"
                            src={a.url}
                            width={152}
                            height={152}
                          />
                        ) : (
                          <span>Vídeo MP4</span>
                        )}
                        <span>{a.name}</span>
                      </button>
                      {a.kind === "image" && (
                        <>
                          {slideButton(a)}
                          {referenceButton(a)}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {(offset > 0 || more) && (
                <div className={s.row}>
                  <PageControls page={1 + offset / 12}
                    previous={<Button
                    size="sm"
                    type="button"
                    variant="outline"
                    disabled={!offset}
                    onClick={() =>
                      void run({ action: "load", offset: offset - 12 })
                    }
                  ><PageLeft aria-hidden/><span>Anterior</span></Button>}
                    next={<Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!more}
                    onClick={() =>
                      void run({ action: "load", offset: offset + 12 })
                    }
                  ><span>Próxima</span><PageRight aria-hidden/></Button>} />
                </div>
              )}
            </>
          )}
          {(tab === 1 || tab === 2) && (
            <>
              <label>
                Tipo de conteúdo
                <select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value)}
                >
                  {templates.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                {tab === 1
                  ? "O que você quer divulgar?"
                  : "Objetivo da sequência"}
                <textarea
                  rows={3}
                  value={brief}
                  onChange={(e) => describe(e.target.value)}
                  maxLength={1500}
                  placeholder="Descreva a oferta, o público e a ação que espera do leitor."
                />
              </label>
              <small>
                {policy}{" "}
                {dirty
                  ? "Salve as alterações em Marca e modelos antes de gerar conteúdo."
                  : ""}
              </small>
            </>
          )}
          {tab === 1 && (
            <>
              <Button
                size="sm"
                type="button"
                disabled={!brief.trim() || dirty}
                onClick={() => void run({ action: "text", brief, context })}
              >
                <Sparkles size={14} /> Gerar texto e ideia de arte
              </Button>
              {caption && (
                <>
                  <label>
                    Legenda sugerida
                    <textarea
                      value={caption}
                      rows={5}
                      onChange={(e) => suggest(e.target.value)}
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onCaption(caption);
                      say("Legenda aplicada ao editor.");
                    }}
                  >
                    Usar legenda
                  </Button>
                </>
              )}
              <div className={st.cols}>
                <label>
                  Formato da arte
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as typeof format)}
                  >
                    {formats.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label} · {f.width} × {f.height}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Modelo de imagem desta arte
                  <select
                    value={choice}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option value="">
                      {config.imageModel
                        ? "Padrão · " + config.imageModel
                        : "Escolha um modelo"}
                    </option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <small>
                {selectedModel
                  ? [
                      "Qualidade " + selectedModel.quality,
                      "Velocidade " + selectedModel.speed,
                      "Consulte o custo no provedor",
                    ].join(" · ")
                  : choice || config.imageModel
                    ? "Confira preço e disponibilidade no provedor."
                    : "Configure sua conexão em Marca e modelos ou use o modelo gráfico sem IA."}
              </small>
              <div className={s.between}>
                <small>
                  {connection === "openai"
                    ? "OpenAI"
                    : connection === "openrouter"
                      ? "OpenRouter"
                      : "IA de imagens"}{" "}
                  · A escolha desta arte não altera o padrão.
                </small>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    select(3);
                    requestAnimationFrame(() => {
                      imageSettings.current?.focus({ preventScroll: true });
                      imageSettings.current?.scrollIntoView({ block: "start" });
                    });
                  }}
                >
                  <Palette size={14} /> Configurar IA de imagens
                </Button>
              </div>
              <fieldset className={st.gallery}>
                <legend>Estilo visual</legend>
                <div className={st.styles}>
                  {styles.map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      aria-pressed={item.id === style}
                      onClick={() => setStyle(item.id)}
                    >
                      <span
                        aria-hidden="true"
                        data-style={item.id}
                        style={{ color: config.accent }}
                      />
                      {item.label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {style === "custom" && (
                <small>
                  O estilo personalizado segue a descrição em Marca e modelos e
                  as suas instruções abaixo.
                </small>
              )}
              {config.referenceId && (
                <div className={s.row}>
                  <small>
                    A referência será enviada ao provedor ao gerar com IA ·{" "}
                    {assets.find((a) => a.id === config.referenceId)?.name ||
                      config.referenceId.slice(0, 8)}
                  </small>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={dirty}
                    onClick={() => void run({ action: "reference", id: null })}
                  >
                    Remover referência
                  </Button>
                </div>
              )}
              {format === "carousel" && (
                <small>
                  Crie uma arte por vez e adicione cada slide ao carrossel na
                  ordem desejada. Use também as imagens de Mídias.
                </small>
              )}
              <label>
                Título da arte
                <input
                  value={title}
                  maxLength={85}
                  onChange={(e) => label(e.target.value)}
                />
              </label>
              <label>
                Descrição da imagem
                <textarea
                  rows={2}
                  value={prompt}
                  maxLength={1500}
                  onChange={(e) => scene(e.target.value)}
                  placeholder="Cenário, objetos e iluminação"
                />
              </label>
              <small>
                Na geração com IA, a referência ativa é enviada ao provedor
                escolhido. A arte terá link público. O modelo gráfico usa as
                cores e a marca, sem custo de IA.
              </small>
              <div className={s.row}>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!title.trim() || dirty}
                  onClick={() =>
                    void run({
                      action: "art",
                      title,
                      brief: title,
                      ai: false,
                      options,
                    })
                  }
                >
                  Usar modelo gráfico
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    dirty ||
                    (!demo && !choice && !config.imageModel) ||
                    !title.trim() ||
                    !(prompt.trim() || brief.trim())
                  }
                  onClick={() =>
                    void run({
                      action: "art",
                      title,
                      brief: prompt.trim() || brief,
                      ai: true,
                      options: { ...options, variation: !!image },
                    })
                  }
                >
                  {image ? "Gerar variação com IA" : "Gerar arte com IA"}
                </Button>
              </div>
              {image && (
                <>
                  <Image
                    unoptimized
                    className={st.art}
                    alt={image.name}
                    src={image.url}
                    width={320}
                    height={320}
                  />
                  <div className={s.row}>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        onMedia(image.url, "image");
                        say("Arte aplicada ao editor.");
                      }}
                    >
                      Usar arte
                    </Button>
                    {slideButton(image)}
                    {referenceButton(image)}
                  </div>
                </>
              )}
            </>
          )}
          {(tab === 0 || tab === 1) && slides.length > 0 && (
            <section className={st.carousel}>
              <h3>Carrossel · {slides.length}/10</h3>
              <div className={s.row}>
                {slides.map((a, i) => (
                  <button
                    type="button"
                    key={a.id}
                    aria-label={"Excluir do carrossel o slide " + (i + 1)}
                    onClick={() =>
                      sequence(slides.filter((item) => item.id !== a.id))
                    }
                  >
                    <Image
                      unoptimized
                      alt=""
                      src={a.url}
                      width={60}
                      height={60}
                    />
                    {i + 1} ×
                  </button>
                ))}
              </div>
              <small>
                Escolha de 2 a 10 imagens. Ao aplicar, a seleção substituirá as
                mídias do editor.
              </small>
              <Button
                size="sm"
                type="button"
                disabled={slides.length < 2}
                onClick={() => {
                  onCarousel(slides.map((a) => a.url));
                  say("Carrossel aplicado ao editor.");
                }}
              >
                Aplicar carrossel
              </Button>
            </section>
          )}
          {tab === 2 && (
            <>
              <label>
                Primeira data e hora no seu dispositivo
                <input
                  type="datetime-local"
                  value={start}
                  onChange={(e) => schedule(e.target.value)}
                />
              </label>
              <div className={st.cols}>
                <label>
                  Publicações
                  <select value={count} onChange={(e) => size(e.target.value)}>
                    {Array.from({ length: 12 }, (_, i) => (
                      <option key={i}>{i + 1}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Intervalo em dias
                  <select
                    value={interval}
                    onChange={(e) => gap(e.target.value)}
                  >
                    {[1, 2, 3, 4, 5, 7, 10, 14, 30].map((d) => (
                      <option key={d}>{d}</option>
                    ))}
                  </select>
                </label>
              </div>
              <small>
                {!accounts.length
                  ? "Selecione as contas no editor. "
                  : accounts.length + " conta(s). "}
                {valid
                  ? "Último rascunho em " +
                    dates[dates.length - 1]!.toLocaleString("pt-BR") +
                    ". "
                  : "Escolha uma data futura. "}
                Nenhum envio automático.
              </small>
              <Button
                type="button"
                size="sm"
                disabled={!accounts.length || !brief.trim() || dirty || !valid}
                onClick={() =>
                  void run({
                    action: "batch",
                    context,
                    key: keyId,
                    accounts,
                    brief,
                    dates: dates.map((d) => d.toISOString()),
                  })
                }
              >
                Criar rascunhos com IA
              </Button>
            </>
          )}
          {tab === 3 && (
            <>
              <div className={st.cols}>
                {field("name", "Marca", 100)}
                <label>
                  Cor principal
                  <input
                    type="color"
                    value={config.accent}
                    onChange={(e) => change({ accent: e.target.value })}
                  />
                </label>
              </div>
              <label className={st.line}>
                <input
                  type="checkbox"
                  checked={config.logo}
                  onChange={(e) => change({ logo: e.target.checked })}
                />
                Usar logo do CRM quando disponível
              </label>
              {field("audience", "Público-alvo", 500)}
              {field("tone", "Tom de voz", 300)}
              {field("products", "Produtos, serviços e diferenciais", 1500)}
              {field("rules", "Regras de conteúdo e exemplos", 1500)}
              {field("style", "Estilo visual", 600)}
              <label>
                Tipografia dos títulos
                <select
                  value={config.lettering}
                  onChange={(e) =>
                    change({
                      lettering: e.target.value as SocialBrand["lettering"],
                    })
                  }
                >
                  <option value="normal">Natural</option>
                  <option value="display">Maiúsculas espaçadas</option>
                  <option value="compact">Compacta</option>
                </select>
              </label>
              {field(
                "textModel",
                "Modelo de texto opcional",
                160,
                "Padrão do CRM · " + model,
              )}
              <div>
                <h3 tabIndex={-1} ref={imageSettings} className="scroll-mt-4">
                  IA de imagens
                </h3>
                <p>
                  Defina o modelo padrão para as artes desta conexão. A IA que
                  escreve as legendas é configurada separadamente.
                </p>
              </div>
              <label>
                Conexão para imagens
                <select
                  value={config.source}
                  onChange={(e) => {
                    change({
                      source: e.target.value as SocialBrand["source"],
                      imageModel: "",
                    });
                    choose("");
                    setToken("");
                    hasKey(false);
                    clearKey(false);
                  }}
                >
                  <option value="crm">Usar conexão de IA do CRM</option>
                  <option value="openai">OpenAI · chave própria</option>
                  <option value="openrouter">OpenRouter · chave própria</option>
                </select>
              </label>
              {connection === "openai" && (
                <small>
                  Para peças finais, experimente GPT Image 2.6 Sunburst. Para
                  testar variações, use Flare.
                </small>
              )}
              {connection === "openrouter" && (
                <small>
                  Para artes com texto, experimente Nano Banana Pro. Para testar
                  variações, use Nano Banana 2.
                </small>
              )}
              {models.length > 0 && (
                <label>
                  Modelo de imagem padrão
                  <select
                    value={
                      models.some((m) => m.id === config.imageModel)
                        ? config.imageModel
                        : ""
                    }
                    onChange={(e) => change({ imageModel: e.target.value })}
                  >
                    <option value="">Personalizado</option>
                    {models.map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.label} · {m.quality}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {field(
                "imageModel",
                "Identificador do modelo de imagem",
                160,
                "Informe o modelo habilitado no provedor",
              )}
              <small>
                O provedor precisa gerar imagens em base64 via API compatível
                com OpenAI ou pelo OpenRouter. O modelo gráfico funciona sem
                essa conexão.
              </small>
              {config.source !== "crm" && (
                <>
                  <label>
                    Chave de imagem
                    <input
                      type="password"
                      autoComplete="new-password"
                      disabled={forget}
                      placeholder={
                        configured
                          ? "Chave salva · deixe em branco para manter"
                          : "Informe a chave"
                      }
                      value={token}
                      onChange={(e) => {
                        setToken(e.target.value);
                        mark(true);
                      }}
                    />
                  </label>
                  {configured && (
                    <label className={st.line}>
                      <input
                        type="checkbox"
                        checked={forget}
                        onChange={(e) => {
                          clearKey(e.target.checked);
                          mark(true);
                        }}
                      />
                      Remover chave de imagem
                    </label>
                  )}
                </>
              )}
              <small>
                Salvar outra conexão remove a chave de imagem anterior. Os dados
                de marca serão usados nas solicitações de conteúdo.
              </small>
              <Button
                type="button"
                size="sm"
                disabled={!config.name.trim()}
                onClick={() =>
                  void run({ action: "settings", config, token, forget })
                }
              >
                Salvar marca e modelos
              </Button>
            </>
          )}
        </fieldset>
      )}
      <div role="status" className={st.status}>
        {busy ? "Processando…" : error || notice}
      </div>
    </section>
  );
}
