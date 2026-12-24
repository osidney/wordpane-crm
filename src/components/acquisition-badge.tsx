import { Megaphone, FileText, Search, PenLine } from "lucide-react";
import { acquisitionText, type Acquisition } from "@/lib/acquisition";
export function AcquisitionBadge({ origin }: { origin?: Acquisition }) {
  if (!origin) return null;
  const Icon = {
    ad: Megaphone,
    post: FileText,
    prospect: Search,
    manual: PenLine,
  }[origin.kind];
  const title = acquisitionText(origin);
  return (
    <span
      className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-lg bg-info-tint px-2 py-1 text-xs font-semibold text-info-text"
      title={title}
      aria-label={title}
    >
      <Icon size={13} className="shrink-0" aria-hidden />
      <span className="truncate">
        {origin.label}
        {origin.detail && " · " + origin.detail}
      </span>
    </span>
  );
}
