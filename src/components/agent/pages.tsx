import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
export function usePages<T>(items: T[], label: string) {
  const [offset, move] = useState(0);
  const [size, resize] = useState(12);
  const total = items.length;
  const start = Math.min(
    offset,
    Math.floor(Math.max(0, total - 1) / size) * size,
  );
  const end = Math.min(total, start + size);
  return {
    items: items.slice(start, end),
    jump: (index: number) => move(Math.floor(Math.max(0, index) / size) * size),
    nav:
      total > 12 ? (
        <nav
          aria-label={label}
          className="flex flex-wrap items-center justify-end gap-2 border-t pt-3 text-xs"
        >
          <span role="status" className="mr-auto">
            {start + 1}–{end} de {total}
          </span>
          <select
            className="rounded-lg border bg-card p-2"
            aria-label={label + " por página"}
            value={size}
            onChange={(e) => {
              resize(Number(e.target.value));
              move(0);
            }}
          >
            {[12, 24, 48].map((n) => (
              <option key={n} value={n}>
                {n} por página
              </option>
            ))}
          </select>
          <PageControls page={Math.floor(start / size) + 1} pages={Math.ceil(total / size)}
            previous={<Button
            size="sm"
            variant="outline"
            disabled={!start}
            onClick={() => move(start - size)}
          ><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button
            size="sm"
            variant="outline"
            disabled={end >= total}
            onClick={() => move(end)}
          ><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </nav>
      ) : null,
  };
}
