"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { topicLabels, type Topic } from "@/lib/pwa-topics";
import { platformFor } from "@/lib/pwa-install";

import { applicationKey, deviceStatus, matchesDevice } from "@/lib/pwa-device";

const diagnosis = {
  local:
    "Os avisos em segundo plano ainda não estão disponíveis nesta instalação.",
  blocked:
    "Avisos bloqueados. Permita notificações nas configurações deste navegador e verifique novamente.",
  repair:
    "A inscrição deste dispositivo precisa ser renovada. Reative os avisos para atualizar o vínculo.",
  on: "Avisos ativos nesta sessão.",
  off: "Avisos desativados nesta sessão.",
};
type Preference = {
  availableTopics: Topic[];
  topics: Topic[];
  enabled: boolean;
  publicKey: string | null;
};
async function preference(
  data?:
    | { topics: Topic[] }
    | { enabled: false }
    | { enabled: true; subscription: PushSubscription },
): Promise<Preference> {
  const res = await fetch("/api/pwa/push", {
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  if (!res.ok) throw new Error();
  return res.json();
}

export function PushPreferences() {
  const [state, set] = useState<{
    status: keyof typeof diagnosis;
    publicKey: string;
    enabled: boolean;
  }>();
  const [prefs, store] = useState<Preference>();
  const [saving, save] = useState(false);
  const [feedback, report] = useState("");
  async function update(next: Topic[]) {
    save(true);
    report("");
    try {
      store(await preference({ topics: next }));
      report("Preferências salvas.");
    } catch {
      report("Não foi possível salvar. Tente novamente.");
    } finally {
      save(false);
    }
  }
  const [message, notify] = useState("Verificando disponibilidade…");
  const [busy, lock] = useState(false);
  const [retry, refresh] = useState(0);
  const [failed, fail] = useState(false);
  function recheck() {
    set(undefined);
    notify("Verificando disponibilidade…");
    fail(false);
    refresh((v) => v + 1);
  }
  useEffect(() => {
    let active = true;
    async function check() {
      try {
        const values = await preference();
        if (active) store(values);
        const { publicKey, enabled } = values;
        if (!active) return;
        if (!(
          "PushManager" in window &&
          "Notification" in window &&
          "serviceWorker" in navigator
        )) {
          return notify(
            platformFor(navigator.userAgent, navigator.maxTouchPoints) === "ios"
              ? "Abra o CRM pelo ícone da Tela de Início para verificar a disponibilidade dos avisos."
              : "Este navegador não oferece suporte aos avisos em segundo plano.",
          );
        }
        const reg = await navigator.serviceWorker.getRegistration("/");
        if (!reg?.active) throw new Error();
        if (!active) return;
        if (!publicKey) {
          const status =
            Notification.permission === "denied" ? "blocked" : "local";
          set({ enabled: false, publicKey: "", status });
          notify(diagnosis[status]);
          return;
        }
        const sub =
          Notification.permission === "denied"
            ? null
            : await reg.pushManager.getSubscription();
        if (!active) return;
        const status = deviceStatus(
          enabled,
          Notification.permission,
          sub,
          publicKey,
        );
        set({ enabled, publicKey, status });
        notify(diagnosis[status]);
      } catch {
        if (active) {
          notify(
            "Não foi possível consultar os avisos. Verifique a conexão e tente novamente.",
          );
          fail(true);
        }
      }
    }
    void check();
    return () => {
      active = false;
    };
  }, [retry]);

  async function test() {
    if (!state || (state.status !== "on" && state.status !== "local") || busy)
      return;
    lock(true);
    try {
      if (
        Notification.permission !== "granted" &&
        (await Notification.requestPermission()) !== "granted"
      ) {
        recheck();
        return;
      }
      const reg = await navigator.serviceWorker.getRegistration("/");
      if (!reg?.active) throw new Error();
      await reg.showNotification("Teste de avisos", {
        body: "Este é um aviso de teste do CRM neste dispositivo.",
        tag: "crm-local-test",
        silent: true,
      });
      notify(
        "Teste solicitado ao dispositivo. Se não aparecer, confira as notificações do sistema e o modo Foco.",
      );
    } catch {
      notify(
        "Não foi possível exibir o teste. Confira as permissões do navegador e do sistema.",
      );
      fail(true);
    } finally {
      lock(false);
    }
  }

  async function change(enable: boolean) {
    if (!state?.publicKey || busy) return;
    lock(true);
    try {
      if (!enable) {
        const result = await preference({ enabled: false });
        if (result.enabled) throw new Error();
        set({
          ...state,
          enabled: false,
          status: state.status === "blocked" ? "blocked" : "off",
        });
        notify("Avisos em segundo plano desativados.");
        const reg = await navigator.serviceWorker
          .getRegistration("/")
          .catch(() => undefined);
        const sub = await reg?.pushManager.getSubscription().catch(() => null);
        await sub?.unsubscribe().catch(() => false);
        return;
      }
      if (Notification.permission !== "granted") {
        const permission = await Notification.requestPermission();
        if (permission === "denied") {
          set({ ...state, status: "blocked" });
          notify(diagnosis.blocked);
          return;
        }
        if (permission !== "granted") {
          notify(
            "Permissão não concedida. Você pode ativar os avisos mais tarde.",
          );
          return;
        }
      }
      const reg = await navigator.serviceWorker.getRegistration("/");
      if (!reg?.active) throw new Error();
      let subscription = await reg.pushManager.getSubscription();
      if (subscription && !matchesDevice(subscription, state.publicKey)) {
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationKey(state.publicKey),
      });
      const result = await preference({ enabled: true, subscription });
      if (!result.enabled || result.publicKey !== state.publicKey)
        throw new Error();
      set({ ...state, status: "on", enabled: true });
      notify(diagnosis.on);
    } catch {
      notify(
        "Não foi possível atualizar os avisos. Verifique a conexão e tente novamente.",
      );
      fail(true);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="grid gap-3 text-sm">
      <p>
        Receba um aviso de nova mensagem mesmo com o CRM fechado, sem exibir o
        conteúdo da conversa.
      </p>
      <p role="status" className="rounded-xl bg-subtle p-3 text-text-2">
        {message}
      </p>
      {prefs?.availableTopics?.length ? (
        <fieldset
          disabled={saving || busy}
          className="grid min-w-0 divide-y rounded-xl border px-3"
        >
          <legend className="px-1 font-semibold">Avisos da minha conta</legend>
          {prefs.availableTopics.map((t) => (
            <label
              key={t}
              className="flex min-h-11 cursor-pointer items-center justify-between gap-2 py-2"
            >
              {topicLabels[t]}
              <input
                type="checkbox"
                className="size-4 shrink-0 accent-[var(--accent)]"
                checked={prefs.topics.includes(t)}
                onChange={(e) =>
                  update(
                    e.target.checked
                      ? [...prefs.topics, t]
                      : prefs.topics.filter((k) => k !== t),
                  )
                }
              />
            </label>
          ))}
        </fieldset>
      ) : null}
      {prefs?.availableTopics?.length ? (
        <p className="text-xs text-text-2" role="status">
          {saving
            ? "Salvando…"
            : feedback ||
              "A escolha vale para todos os dispositivos desta conta. Ative os avisos em cada dispositivo."}
        </p>
      ) : null}
      {failed ? (
        <Button type="button" onClick={recheck}>
          Tentar novamente
        </Button>
      ) : (
        state && (
          <>
            {state.status === "blocked" ? (
              <Button type="button" disabled={busy} onClick={recheck}>
                Verificar novamente
              </Button>
            ) : state.status === "on" || state.status === "local" ? (
              <>
                <p className="text-xs text-text-2">
                  O teste verifica somente este dispositivo e não usa o
                  servidor.
                </p>
                <Button type="button" disabled={busy} onClick={test}>
                  Testar aviso local
                </Button>
              </>
            ) : (
              <Button
                type="button"
                disabled={busy}
                onClick={() => change(true)}
              >
                {busy
                  ? "Atualizando…"
                  : state.status === "repair"
                    ? "Reativar avisos"
                    : "Ativar avisos"}
              </Button>
            )}
            {state.enabled && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => change(false)}
              >
                Desativar avisos
              </Button>
            )}
          </>
        )
      )}
    </div>
  );
}
