// O contador do menu continua sendo a referência mesmo sem suporte do sistema.
export async function syncPwaBadge(unread: number, logout = false) {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  try {
    if (logout) {
      // A sessão pode ser encerrada em outra aba do mesmo navegador.
      await navigator.clearAppBadge?.();
      return;
    }
    const installed = (navigator as Navigator & { standalone?: boolean }).standalone ||
      window.matchMedia?.("(display-mode: standalone)").matches;
    if (!installed) return;
    if (Number.isSafeInteger(unread) && unread > 0) {
      await navigator.setAppBadge?.(unread);
    } else {
      await navigator.clearAppBadge?.();
    }
  } catch {
    // O sistema pode bloquear o indicador. Não solicitar permissões aqui.
  }
}
