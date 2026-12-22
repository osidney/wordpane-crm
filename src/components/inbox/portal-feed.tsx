"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  useRef,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Headset, X } from "lucide-react";
import { portalHref, type PortalRow } from "@/lib/portal-inbox";

type Feed = {
  rows: PortalRow[];
  error: boolean;
  refresh: () => void;
  more?: () => void;
};
const Context = createContext<Feed>({
  rows: [],
  refresh: () => {},
  error: false,
});
export const usePortalFeed = () => useContext(Context);
export function PortalFeed({
  children,
  current,
}: {
  children: ReactNode;
  current: string;
}) {
  const inbox = usePathname() === "/inbox",
    selected = useSearchParams().get("portal");
  const [rows, setRows] = useState<PortalRow[]>([]),
    [error, setError] = useState(false),
    [limit, setLimit] = useState(100),
    [more, setMore] = useState(false),
    [version, update] = useState(0);
  const [alerts, setAlerts] = useState<PortalRow[]>([]);
  const seen = useRef<Map<string, string> | null>(null);
  useEffect(() => {
    const abort = new AbortController();
    let busy = false;
    async function load() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const params = new URLSearchParams({
          limit: String(inbox ? limit : 8),
        });
        if (inbox && selected) params.set("portal", selected);
        const response = await fetch("/api/portal-inbox?" + params, {
          signal: abort.signal,
          cache: "no-store",
        });
        if (!response.ok) {
          if (response.status === 403) setRows([]);
          throw Error();
        }
        const data: { rows: PortalRow[]; more: boolean } =
          await response.json();
        if (abort.signal.aborted) return;
        const previous = seen.current;
        const latest = new Map(previous);
        const fresh = data.rows.filter((r) => {
          const prior = previous?.get(r.id);
          latest.set(r.id, r.lastId);
          return (
            previous &&
            r.unread &&
            r.status !== "resolved" &&
            (!r.assigneeId || r.assigneeId === current) &&
            prior !== r.lastId &&
            (prior || Date.now() - Date.parse(r.time) < 60000)
          );
        });
        seen.current = latest;
        setAlerts((old) =>
          [
            ...fresh,
            ...old.filter((a) =>
              data.rows.some(
                (r) =>
                  r.id === a.id &&
                  r.lastId === a.lastId &&
                  r.unread &&
                  r.status !== "resolved",
              ),
            ),
          ].slice(0, 4),
        );
        setRows(data.rows);
        setMore(data.more);
        setError(false);
      } catch {
        if (!abort.signal.aborted) setError(true);
      } finally {
        busy = false;
      }
    }
    void load();
    const timer = setInterval(load, inbox ? 12000 : 25000);
    document.addEventListener("visibilitychange", load);
    return () => {
      abort.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [inbox, selected, limit, version, current]);
  const dismiss = () => setAlerts((a) => a.slice(1));
  const first = alerts[0];
  useEffect(() => {
    if (first) {
      const t = setTimeout(dismiss, 9500);
      return () => clearTimeout(t);
    }
  }, [first]);
  return (
    <Context.Provider
      value={{
        rows,
        error,
        refresh: () => update((n) => n + 1),
        more:
          more && limit < 10000 ? () => setLimit((n) => n + 100) : undefined,
      }}
    >
      {children}
      {first && (
        <aside
          role="status"
          className="fixed bottom-20 right-3 z-50 flex w-[min(22rem,94vw)] gap-3 rounded-2xl border bg-card p-4 text-sm shadow-xl md:bottom-5"
        >
          <Headset size={20} className="shrink-0 text-brand-text" />
          <Link
            href={portalHref(first.id)}
            onClick={dismiss}
            className="min-w-0 flex-1"
          >
            <strong>Nova mensagem no portal</strong>
            <span className="block truncate">
              {first.name} · {first.title}
            </span>
            <span className="font-semibold text-brand-text">
              Abrir conversa
            </span>
          </Link>
          <button aria-label="Dispensar aviso" onClick={dismiss}>
            <X size={16} />
          </button>
        </aside>
      )}
    </Context.Provider>
  );
}
