"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

export const InboxWorkspace = createContext({
  userKey: "",
  focus: false,
  setFocus: (_value: boolean) => {},
});
export const panelMedia = "(min-width: 1280px)";
export const phoneMedia = "(max-width: 767px)";

export function viewKey(userKey: string, side: "details" | "list") {
  return `wp.inbox.${userKey}.${side}`;
}

export function readView(userKey: string, side: "details" | "list", fallback: boolean) {
  try {
    if (userKey) {
      const value = localStorage.getItem(viewKey(userKey, side));
      if (value === "1" || value === "0") return value === "1";
    }
  } catch { /* O navegador pode bloquear o armazenamento local. */ }
  return fallback;
}

function saveView(userKey: string, side: "details" | "list", value: boolean) {
  if (!userKey) return;
  try { localStorage.setItem(viewKey(userKey, side), value ? "1" : "0"); }
  catch { /* A escolha continua válida enquanto esta tela estiver aberta. */ }
}

export function useInboxView(threadKey: string | null) {
  const {userKey, focus, setFocus} = useContext(InboxWorkspace);
  const [compact, setCompact] = useState(false);
  const [details, setDetails] = useState(false);
  const [wide, setWide] = useState(false);
  const [shopWide, setShopWide] = useState(false);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    setCompact(readView(userKey, "list", false));
    setDetails(readView(userKey, "details", true));
    const media = matchMedia(panelMedia);
    const mobile = matchMedia(phoneMedia);
    const twoColumns = matchMedia("(min-width: 1024px)");
    const sync = () => {
      setWide(media.matches);
      setShopWide(twoColumns.matches);
      setDrawer(false);
      if (mobile.matches) setFocus(false);
    };
    sync();
    media.addEventListener("change",sync);
    mobile.addEventListener("change",sync);
    twoColumns.addEventListener("change",sync);
    return () => {
      media.removeEventListener("change",sync);
      mobile.removeEventListener("change",sync);
      twoColumns.removeEventListener("change",sync);
      setFocus(false);
    };
  }, [userKey, setFocus]);

  useEffect(() => {
    setDrawer(false);
    if (!threadKey) setFocus(false);
  }, [threadKey, setFocus]);

  const togglePanel = useCallback((open:boolean) => {
    // O modo foco é uma sobreposição temporária e nunca altera as preferências.
    if (!wide || focus) setDrawer(open);
    else {
      setDetails(open);
      saveView(userKey, "details", open);
    }
  }, [wide, focus, userKey]);

  const toggleList = () => {
    if (focus) setFocus(false);
    const next = !(focus || compact);
    setCompact(next);
    saveView(userKey, "list", next);
  };

  useEffect(() => {
    if (!drawer && !focus) return;
    const handle = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented ||
          document.querySelector('dialog[open], [role="menu"], [role="listbox"]')) return;
      if (drawer) setDrawer(false);
      else setFocus(false);
    };
    window.addEventListener("keydown",handle);
    return () => window.removeEventListener("keydown",handle);
  },[drawer,focus,setFocus]);

  return {
    compact: compact || focus, toggleList, shopWide,
    panelOpen: drawer || (wide && details && !focus), drawer, togglePanel,
    focus, toggleFocus: () => { setDrawer(false); setFocus(!focus); },
  };
}

/** Mantém o editor visível quando o teclado do celular ocupa a parte inferior da tela. */
export function useInboxViewport(activeKey: string | null, panelOpen = false) {
  const inboxRoot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    const shell = inboxRoot.current?.closest<HTMLElement>(".app-marco");
    if (!viewport || !shell || !activeKey || panelOpen) return;
    const update = () => {
      const phone = window.matchMedia(phoneMedia).matches;
      if (phone && viewport.scale === 1 && viewport.height < window.innerHeight - 60) {
        shell.style.setProperty("--inbox-height", viewport.height + "px");
        shell.style.setProperty("--inbox-top", viewport.offsetTop + "px");
      } else reset();
    };
    function reset() {
      shell?.style.removeProperty("--inbox-height");
      shell?.style.removeProperty("--inbox-top");
    }
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      reset();
    };
  }, [activeKey, panelOpen]);
  return inboxRoot;
}
