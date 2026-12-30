import { CHANNEL_LABEL } from "@/lib/channels";
import { AvatarChannel } from "./avatar-channel";
import type { ConversationDto } from "@/lib/types";
import { cn, formatPhone } from "@/lib/utils";
import { CustomerAvatar } from "./customer-avatar";

export function ConversationContactIdentity({
  conversation,
  order,
  inDetails = false,
  nameClassName,
  phoneClassName = "text-text-2",
}: {
  conversation: ConversationDto;
  order?: React.ReactNode;
  inDetails?: boolean;
  nameClassName?: string;
  phoneClassName?: string;
}) {
  const { contact, channel, accountName, group } = conversation;
  const channelName = group ? "Grupo do WhatsApp" : CHANNEL_LABEL[channel];
  const account = accountName?.trim();
  const accountIncludesChannel = account?.toLowerCase().startsWith(channelName.toLowerCase());
  const accountLabel = account && !accountIncludesChannel ? channelName + " · " + account : account || channelName;
  return (
    <div className={cn("flex min-w-0 items-center gap-3", !inDetails && "flex-1 p-1 max-md:gap-1")}>
      <AvatarChannel channel={channel}>
        <CustomerAvatar name={contact.name} channel={channel} seed={contact.id} size={inDetails ? "lg" : "md"} />
      </AvatarChannel>
      <div className={cn("min-w-0", !inDetails && "flex-1 [container:contact-name_/_inline-size]")}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <p className={nameClassName ?? "[overflow-wrap:anywhere] text-[15px] font-bold leading-tight tracking-tight lg:text-lg lg:font-semibold"} title={contact.name}>
            {contact.name}
          </p>
          {order}
        </div>
        {conversation.instagramOrigin && <p className={cn("mt-1 truncate text-xs", inDetails ? phoneClassName : "crm-band-muted")} title={"Comentário no Instagram · " + conversation.instagramOrigin.rule}>
          Comentário no Instagram · {conversation.instagramOrigin.rule}
        </p>}
        {inDetails ? (
          group ? <p className={cn("mt-1 text-xs", phoneClassName)}>Grupo do WhatsApp{accountName ? " · " + accountName : ""}</p> : contact.phone && <p className={cn("mt-1 text-xs tabular-nums", phoneClassName)}>{formatPhone(contact.phone)}</p>
        ) : (
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs crm-band-muted [overflow-wrap:anywhere]">
            {!group && contact.phone && <span className="tabular-nums">{formatPhone(contact.phone)}</span>}
            <span className="font-medium" title={accountLabel}>{accountLabel}</span>
          </p>
        )}
        {inDetails && !group && <p className="mt-1 text-xs text-text-2 [overflow-wrap:anywhere] md:hidden">
          {accountLabel}
        </p>}
      </div>
    </div>
  );
}
