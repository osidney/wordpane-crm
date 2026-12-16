export async function mediaRequest<T>(url: string, parent?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  parent?.throwIfAborted();
  parent?.addEventListener("abort", cancel, { once:true });
  const timer = setTimeout(cancel, 15000);
  try {
    const res = await fetch(url, { signal: controller.signal, cache:"no-store" });
    const body = await res.json();
    if (!res.ok) throw new Error(body?.error?.message || "Mídia indisponível.");
    return body as T;
  } catch (error) {
    if (controller.signal.aborted) throw new Error("A consulta de mídia demorou mais de 15 segundos. Tente novamente.");
    if (error instanceof SyntaxError || error instanceof TypeError) throw new Error("Não foi possível consultar a mídia. Tente novamente.");
    throw error;
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort",cancel);
  }
}
