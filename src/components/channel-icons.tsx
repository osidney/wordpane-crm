import { forwardRef } from "react";
import type { LucideIcon, LucideProps } from "lucide-react";
import type { Channel } from "@/lib/channels";
import { ChannelBadge } from "./channel-badge";

// Use the same channel marks in navigation, page headers and the inbox.
function channelIcon(channel: Channel): LucideIcon {
  const Icon = forwardRef<SVGSVGElement,LucideProps>(({size, className, "aria-hidden": hidden},ref) => (
    <svg ref={ref} aria-hidden={hidden ?? true} className={className} width={size ?? 20} height={size ?? 20}
      viewBox="0 0 24 24" stroke="none">
      <foreignObject width="24" height="24">
        <ChannelBadge channel={channel} className="!flex !size-6 !rounded-md" />
      </foreignObject>
    </svg>
  ));
  Icon.displayName=channel+"Icon";
  return Icon;
}
export const Instagram = channelIcon("instagram");
export const WhatsApp = channelIcon("whatsapp");
export const Messenger = channelIcon("messenger");
export const TikTok = channelIcon("tiktok");
export const Telegram = channelIcon("telegram");
