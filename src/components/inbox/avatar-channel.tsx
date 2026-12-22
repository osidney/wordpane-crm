import type { ReactNode } from "react";
import { Mail, Headset } from "lucide-react";
import { ChannelBadge, type BrandedChannel } from "@/components/channel-badge";

export function AvatarChannel({ children, channel, windowOpen }: {
  children: ReactNode;
  channel?: BrandedChannel | "email" | "portal";
  windowOpen?: boolean;
}) {
  return <span className="relative inline-flex shrink-0">
    {children}
    {channel && <span className="absolute -bottom-0.5 -right-0.5 inline-flex rounded-full bg-card p-[2px]">
      {channel==="portal"?<Headset className="size-4 rounded-full bg-brand-tint p-[1px] text-brand-text" aria-label="Portal do cliente"/>:channel === "email"
        ? <span className="grid size-4 place-items-center rounded-full bg-subtle text-text-2" role="img" aria-label="E-mail">
            <Mail aria-hidden="true" size={11} />
          </span>
        : <ChannelBadge channel={channel} className="!size-4 !rounded-full" />}
    </span>}
    {windowOpen && <span title="Janela de atendimento aberta"
      className="absolute right-0 top-0 size-2.5 rounded-full border-2 border-card bg-success" />}
  </span>;
}
