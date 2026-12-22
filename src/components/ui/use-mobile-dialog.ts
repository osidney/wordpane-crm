"use client";

import { useEffect, type RefObject } from "react";

/** Fit the native dialog to the portion of the screen above the keyboard. */
export function useMobileDialog(ref: RefObject<HTMLDialogElement | null>) {
  useEffect(() => {
    const dialog = ref.current;
    const viewport = window.visualViewport;
    if (!dialog || !viewport) return;
    let frame = 0;
    const clear = () => {
      dialog.style.removeProperty("--keyboard-height");
      dialog.style.removeProperty("--keyboard-top");
    };
    const update = () => {
      cancelAnimationFrame(frame);
      if (window.innerWidth >= 768 || viewport.scale !== 1 ||
          window.innerHeight - viewport.height < 60) {
        clear();
        return;
      }
      dialog.style.setProperty("--keyboard-height", viewport.height + "px");
      dialog.style.setProperty("--keyboard-top", viewport.offsetTop + "px");
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        if (field instanceof HTMLElement && dialog.contains(field) &&
            field.matches("input, textarea, [contenteditable=true]")) {
          field.scrollIntoView({block:"nearest", inline:"nearest"});
        }
      });
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    dialog.addEventListener("focusin", update);
    window.addEventListener("resize", update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      dialog.removeEventListener("focusin", update);
      window.removeEventListener("resize", update);
      clear();
    };
  }, [ref]);
}
