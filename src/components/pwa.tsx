"use client";

import { useEffect, useState } from "react";
import { CrmDialog } from "./ui/crm-dialog";
import { Button } from "./ui/button";
import { platformFor, guides } from "@/lib/pwa-install";
import { MonitorDown, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";

type EventoInstalacion = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function RegistrarServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Sin service worker WordPane CRM funciona igual, en la pestaña.
    });
  }, []);
  return null;
}

// El aviso puede llegar antes de que el menú se monte (o mientras se navega
// entre pantallas): se guarda fuera de React para no perderlo.
const g = globalThis as unknown as {
  installedHere?: boolean;
  __wordpanecrmInstalacion?: EventoInstalacion | null;
  __wordpanecrmInstalacionOyentes?: Set<() => void>;
};
function oyentes(): Set<() => void> {
  g.__wordpanecrmInstalacionOyentes ??= new Set();
  return g.__wordpanecrmInstalacionOyentes;
}
function avisar() {
  for (const f of oyentes()) f();
}
if (
  typeof window !== "undefined" &&
  !("__wordpanecrmInstalacionEscucha" in window)
) {
  Object.defineProperty(window, "__wordpanecrmInstalacionEscucha", { value: true });
  window.addEventListener("beforeinstallprompt", (e) => {
    // Sin esto, Chrome enseña su propia barra en el celular en el peor momento.
    e.preventDefault();
    g.installedHere = false;
    g.__wordpanecrmInstalacion = e as EventoInstalacion;
    avisar();
  });
  window.addEventListener("appinstalled", () => {
    g.installedHere = true;
    g.__wordpanecrmInstalacion = null;
    avisar();
  });
}

function useInstall() {
  const [state, set] = useState<{
    installed: boolean;
    available: boolean;
    platform: keyof typeof guides;
  }>();
  useEffect(() => {
    const mode = window.matchMedia("(display-mode: standalone)");
    const read = () =>
      set({
        installed:
          mode.matches ||
          !!g.installedHere ||
          !!(navigator as Navigator & { standalone?: boolean }).standalone,
        available: !!g.__wordpanecrmInstalacion,
        platform: platformFor(navigator.userAgent, navigator.maxTouchPoints),
      });
    read();
    oyentes().add(read);
    mode.addEventListener("change", read);
    return () => {
      oyentes().delete(read);
      mode.removeEventListener("change", read);
    };
  }, []);
  return state;
}
export function InstallGuide() {
  const state = useInstall();
  const [choice, setChoice] = useState<keyof typeof guides>();
  const [message, setMessage] = useState("");
  const device = choice ?? state?.platform ?? "desktop";
  async function install() {
    const event = g.__wordpanecrmInstalacion;
    if (!event) return;
    g.__wordpanecrmInstalacion = null;
    avisar();
    try {
      await event.prompt();
      const result = await event.userChoice;
      setMessage(
        result?.outcome === "accepted"
          ? "Instalação solicitada ao navegador."
          : "Você pode instalar mais tarde pelo navegador.",
      );
    } catch {
      setMessage("Use o menu do navegador para instalar.");
    }
  }
  if (!state) return <p role="status">Verificando o dispositivo…</p>;
  if (state.installed)
    return (
      <p
        role="status"
        className="flex items-center gap-2 rounded-xl bg-brand-tint p-3 text-sm font-semibold text-brand-text"
      >
        <CheckCircle2 size={18} />
        CRM instalado neste dispositivo
      </p>
    );
  return (
    <div className="grid min-w-0 gap-4 text-sm">
      {state.available && (
        <Button onClick={install}>
          <MonitorDown size={17} />
          Instalar agora
        </Button>
      )}
      {message && (
        <p role="status" className="text-text-2">
          {message}
        </p>
      )}
      <label className="grid gap-1.5 font-semibold">
        Dispositivo
        <select
          className="w-full rounded-xl border bg-background px-3 py-2"
          value={device}
          onChange={(e) => setChoice(e.target.value as keyof typeof guides)}
        >
          {Object.entries(guides).map(([id, item]) => (
            <option key={id} value={id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <ol className="grid gap-3">
        {guides[device].steps.map((step, i) => (
          <li className="flex items-start gap-3 leading-5" key={step}>
            <span
              aria-hidden
              className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-tint text-xs font-bold text-brand-text"
            >
              {i + 1}
            </span>
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function BotonInstalar({ className }: { className?: string }) {
  const state = useInstall();
  const [show, setShow] = useState(false);
  if (!state || state.installed) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setShow(true)}
        className={cn("w-full text-left", className)}
      >
        <MonitorDown
          className="size-5 shrink-0 text-text-3"
          strokeWidth={1.8}
          aria-hidden
        />
        Instalar CRM
      </button>
      {show && (
        <CrmDialog
          compact
          title="Instalar CRM"
          icon={MonitorDown}
          onClose={() => setShow(false)}
        >
          <InstallGuide />
        </CrmDialog>
      )}
    </>
  );
}

export function InstallInvite({ userKey }: { userKey: string }) {
  const state = useInstall();
  const [visible, setVisible] = useState(false);
  const [show, setShow] = useState(false);
  const key = "pwa-invite:" + userKey;
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (
          !localStorage.getItem(key) &&
          !document.querySelector("dialog[open]")
        )
          setVisible(true);
      } catch {
        /* A instalação permanece acessível pelo perfil. */
      }
    }, 3500);
    return () => clearTimeout(timer);
  }, [key]);
  if (
    !state ||
    state.installed ||
    (!state.available && state.platform !== "ios" && state.platform !== "mac")
  )
    return null;
  function close() {
    setVisible(false);
    try {
      localStorage.setItem(key, "1");
    } catch {
      /* private */
    }
  }
  return (
    <>
      {visible && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-brand-tint px-3 py-1.5 text-sm text-brand-text">
          <button
            className="flex min-h-9 items-center gap-2 text-left font-semibold"
            onClick={() => {
              close();
              setShow(true);
            }}
          >
            <MonitorDown size={17} />
            Instalar CRM neste dispositivo
          </button>
          <button
            className="grid size-9 shrink-0 place-items-center rounded-lg hover:bg-background"
            aria-label="Dispensar convite de instalação"
            onClick={close}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {show && (
        <CrmDialog
          compact
          title="Instalar CRM"
          icon={MonitorDown}
          onClose={() => setShow(false)}
        >
          <InstallGuide />
        </CrmDialog>
      )}
    </>
  );
}
