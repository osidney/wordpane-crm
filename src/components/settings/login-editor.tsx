"use client";
import { useState } from "react";
import { glyphs, newLogin, type LoginTheme } from "@/lib/settings-center";
import type { Branding } from "@/lib/branding";
import { usePreference } from "./preference-editor";
import { LoginSurface, symbols } from "./login-surface";
import s from "./center.module.css";
import l from "./login-surface.module.css";
async function resize(file: File, width: number) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 8000000
  )
    throw Error();
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, width / bitmap.width, width / bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const result = canvas.toDataURL("image/webp", 0.83);
  if (result.length > 550000 || !result.startsWith("data:image/"))
    throw Error();
  return result;
}
export function LoginEditor({
  brand,
  portal = false,
  defaults,
  initial,
  revision,
}: {
  brand: Branding;
  portal?: boolean;
  defaults?: LoginTheme;
  initial: LoginTheme | null;
  revision: number;
}) {
  const section = portal ? "portal-login" : "login";
  const { draft, change, bar, busy } = usePreference(
    { section, value: initial },
    revision,
  );
  const [mobile, toggle] = useState(false),
    [screen, view] = useState("Entrar"),
    [error, notice] = useState(""),
    [loading, wait] = useState(false);
  if (draft.section !== "login" && draft.section !== "portal-login")
    return null;
  const theme = draft.value ?? defaults ?? newLogin(brand.accent);
  const t =
    portal && theme.autoFeatures && defaults
      ? { ...theme, features: defaults.features }
      : theme;
  function patch(part: Partial<LoginTheme>) {
    change({ section, value: { ...t, ...part } });
  }
  function file(k: "photo" | "logo") {
    return (
      <div>
        <label>
          {k === "logo" ? "Logo exclusiva do login" : "Imagem de fundo"}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              wait(true);
              notice("");
              try {
                patch({ [k]: await resize(file, k === "logo" ? 600 : 1600) });
              } catch {
                notice(
                  "Use uma imagem PNG, JPEG ou WebP menor e com até 8 MB.",
                );
              } finally {
                wait(false);
              }
            }}
          />
        </label>
        {t[k] && (
          <button className={s.btn} onClick={() => patch({ [k]: "" })}>
            Remover imagem
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={s.page}>
      <div className={l.editor}>
        <fieldset className={s.stack} disabled={busy || loading}>
          <section className={s.box}>
            <h2>{portal ? "Login do portal" : "Login do CRM"}</h2>
            <p>
              {portal
                ? "As alterações valem apenas para o acesso dos clientes."
                : "O painel lateral e a marca também aparecem no cadastro e na recuperação de senha da equipe."}
            </p>
            <div className={s.stack}>
              <div className={s.grid}>
                <label>
                  Painel lateral
                  <select
                    value={t.panel ?? "Destaques"}
                    onChange={(e) =>
                      patch({ panel: e.target.value as LoginTheme["panel"] })
                    }
                  >
                    {!portal && <option>Gráfico</option>}
                    <option>Destaques</option>
                    <option>Somente texto</option>
                  </select>
                </label>
                <label>
                  Tipografia
                  <select
                    value={t.font ?? "Padrão do CRM"}
                    onChange={(e) =>
                      patch({ font: e.target.value as LoginTheme["font"] })
                    }
                  >
                    {[
                      "Padrão do CRM",
                      "Inter",
                      "Manrope",
                      "Urbanist",
                      "DM Sans",
                      "Archivo",
                      "Atkinson",
                      "IBM Plex Sans",
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Posição do formulário
                  <select
                    value={t.layout}
                    onChange={(e) =>
                      patch({ layout: e.target.value as LoginTheme["layout"] })
                    }
                  >
                    {["Direita", "Esquerda", "Centro"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Fundo
                  <select
                    value={t.background}
                    onChange={(e) =>
                      patch({
                        background: e.target.value as LoginTheme["background"],
                      })
                    }
                  >
                    {["Automático", "Cor sólida", "Degradê", "Imagem"].map(
                      (x) => (
                        <option key={x}>{x}</option>
                      ),
                    )}
                  </select>
                </label>
              </div>
              {t.background === "Imagem" && file("photo")}
              {["Cor sólida", "Degradê"].includes(t.background) && (
                <div className={s.grid}>
                  <label>
                    Cor inicial
                    <input
                      type="color"
                      value={t.first}
                      onChange={(e) => patch({ first: e.target.value })}
                    />
                  </label>
                  {t.background === "Degradê" && (
                    <label>
                      Cor final
                      <input
                        type="color"
                        value={t.second}
                        onChange={(e) => patch({ second: e.target.value })}
                      />
                    </label>
                  )}
                </div>
              )}
              <label>
                <input
                  type="checkbox"
                  checked={t.inherit}
                  onChange={(e) => patch({ inherit: e.target.checked })}
                />
                Usar a cor de destaque do CRM
              </label>
              {!t.inherit && (
                <label>
                  Cor de destaque
                  <input
                    type="color"
                    value={t.accent}
                    onChange={(e) => patch({ accent: e.target.value })}
                  />
                </label>
              )}
              {file("logo")}
              {error && <p role="alert">{error}</p>}
            </div>
          </section>
          <section className={s.box}>
            <h2>Textos de acesso</h2>
            <div className={s.stack}>
              <label>
                Título do formulário
                <input
                  maxLength={72}
                  placeholder={
                    portal ? "Entre no seu portal" : "Boas-vindas de volta"
                  }
                  value={t.heading ?? ""}
                  onChange={(e) => patch({ heading: e.target.value })}
                />
              </label>
              <label>
                Mensagem de boas-vindas
                <textarea
                  rows={2}
                  maxLength={240}
                  placeholder={
                    portal
                      ? "Informe o e-mail que recebeu o convite."
                      : "Entre para continuar de onde parou."
                  }
                  value={t.welcome ?? ""}
                  onChange={(e) => patch({ welcome: e.target.value })}
                />
              </label>
              <label>
                Título do painel lateral
                <input
                  maxLength={160}
                  value={t.title}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </label>
              <label>
                Descrição do painel lateral
                <textarea
                  placeholder={
                    portal
                      ? brand.portalWelcome ||
                        "Acompanhe seus serviços, consulte documentos e fale com a equipe quando precisar."
                      : undefined
                  }
                  rows={3}
                  maxLength={300}
                  value={t.description}
                  onChange={(e) => patch({ description: e.target.value })}
                />
              </label>
              <label>
                Rodapé
                <input
                  maxLength={160}
                  value={t.footer}
                  onChange={(e) => patch({ footer: e.target.value })}
                />
              </label>
              {(["helpUrl", "privacyUrl", "termsUrl"] as const).map(
                (field, i) => (
                  <label key={field}>
                    {
                      [
                        "Ajuda e suporte",
                        "Política de privacidade",
                        "Termos de uso",
                      ][i]
                    }{" "}
                    · opcional
                    <input
                      type="url"
                      maxLength={500}
                      placeholder="https://"
                      value={t[field] ?? ""}
                      onChange={(e) => patch({ [field]: e.target.value })}
                    />
                  </label>
                ),
              )}
            </div>
          </section>
          {(t.panel ?? "Destaques") === "Destaques" && (
            <section className={s.box}>
              <h2>Funcionalidades em destaque</h2>
              <p>
                Exibidas em telas maiores. Abra um item para escolher seu ícone.
              </p>
              {portal && (
                <label className={s.row}>
                  <input
                    type="checkbox"
                    checked={!!t.autoFeatures}
                    onChange={(e) => patch({ autoFeatures: e.target.checked })}
                  />{" "}
                  Acompanhar os módulos ativos automaticamente
                </label>
              )}
              {(!portal || !t.autoFeatures) && (
                <>
                  {t.features.map((f, i) => {
                    const Icon = symbols[glyphs.indexOf(f.icon)]!;
                    const update = (v: Partial<typeof f>) =>
                      patch({
                        features: t.features.map((x, j) =>
                          i === j ? { ...x, ...v } : x,
                        ),
                      });
                    return (
                      <details key={i}>
                        <summary>
                          <Icon className="inline" size={16} />{" "}
                          {f.title || "Novo destaque"}{" "}
                          {f.enabled ? "" : "· oculto"}
                        </summary>
                        <div className={s.stack}>
                          <label>
                            Título
                            <input
                              value={f.title}
                              maxLength={160}
                              onChange={(e) =>
                                update({ title: e.target.value })
                              }
                            />
                          </label>
                          <label>
                            Descrição
                            <input
                              value={f.description}
                              maxLength={240}
                              onChange={(e) =>
                                update({ description: e.target.value })
                              }
                            />
                          </label>
                          <div className={l.picker}>
                            {symbols.map((Symbol, j) => (
                              <button
                                key={j}
                                aria-label={
                                  glyphs[j] === "Pipeline"
                                    ? "Funis de vendas"
                                    : glyphs[j]
                                }
                                title={
                                  glyphs[j] === "Pipeline"
                                    ? "Funis de vendas"
                                    : glyphs[j]
                                }
                                aria-pressed={glyphs[j] === f.icon}
                                onClick={() => update({ icon: glyphs[j] })}
                              >
                                <Symbol size={18} />
                              </button>
                            ))}
                          </div>
                          <div className={s.row}>
                            <label>
                              <input
                                type="checkbox"
                                checked={f.enabled}
                                onChange={(e) =>
                                  update({ enabled: e.target.checked })
                                }
                              />
                              Exibir
                            </label>
                            <button
                              className={s.btn}
                              onClick={() =>
                                patch({
                                  features: t.features.filter(
                                    (_, j) => j !== i,
                                  ),
                                })
                              }
                            >
                              Remover
                            </button>
                          </div>
                        </div>
                      </details>
                    );
                  })}
                  <button
                    className={s.btn}
                    disabled={t.features.length >= 8}
                    onClick={() =>
                      patch({
                        features: [
                          ...t.features,
                          {
                            title: "Novo destaque",
                            description: "",
                            icon: "Início",
                            enabled: true,
                          },
                        ],
                      })
                    }
                  >
                    Adicionar destaque
                  </button>
                </>
              )}
            </section>
          )}
          <button
            className={s.btn}
            onClick={() => change({ section, value: null })}
          >
            Restaurar tela original
          </button>
        </fieldset>
        <aside className={l.preview}>
          <div className={s.box}>
            <h2>Prévia do acesso</h2>
            <div className={s.head}>
              <div className={s.tabs}>
                <button aria-pressed={!mobile} onClick={() => toggle(false)}>
                  Desktop
                </button>
                <button aria-pressed={mobile} onClick={() => toggle(true)}>
                  Celular
                </button>
              </div>
              <label>
                <select
                  aria-label="Tela"
                  value={screen}
                  onChange={(e) => view(e.target.value)}
                >
                  {(portal
                    ? ["Entrar", "Entrar com senha", "Recuperar acesso"]
                    : [
                        "Entrar",
                        "Criar conta",
                        "Recuperar senha",
                        "Redefinir senha",
                      ]
                  ).map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className={l.frame} data-mobile={mobile}>
              <LoginSurface theme={t} brand={brand} preview portal={portal}>
                <div className={l.sample}>
                  <strong>
                    {screen === "Entrar"
                      ? t.heading ||
                        (portal
                          ? "Entre no seu portal"
                          : "Boas-vindas de volta")
                      : screen}
                  </strong>
                  {screen === "Entrar" && (
                    <p>
                      {t.welcome ||
                        (portal
                          ? "Informe o e-mail que recebeu o convite."
                          : "Entre para continuar de onde parou.")}
                    </p>
                  )}
                  {screen === "Criar conta" && <span>Nome</span>}
                  {screen !== "Redefinir senha" && <span>E-mail</span>}
                  {screen !== "Recuperar senha" &&
                    (!portal || screen === "Entrar com senha") && (
                      <span>Senha</span>
                    )}
                  <b>
                    {portal && screen !== "Entrar com senha"
                      ? "Receber código"
                      : screen}
                  </b>
                </div>
              </LoginSurface>
            </div>
            {!draft.value && (
              <button type="button" className={s.btn} onClick={() => patch({})}>
                Usar este tema
              </button>
            )}
            {!draft.value && <p>Prévia do padrão de acesso.</p>}
          </div>
        </aside>
      </div>
      {!loading && bar}
    </div>
  );
}
