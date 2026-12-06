import { CHANNEL_LABEL } from "@/lib/channels";
import { AvatarChannel } from "./avatar-channel";
import type { ConversationDto } from "@/lib/types";
import { cn, formatPhone } from "@/lib/utils";
import { CustomerAvatar } from "./customer-avatar";

export function ConversationContactIdentity({
  conversation,
  inDetails = false,
  nameClassName,
}: {
  conversation: ConversationDto;
  inDetails?: boolean;
  nameClassName?: string;
}) {
  const { contact, channel, accountName } = conversation;
  return (
    <div className={cn("flex min-w-0 items-center gap-3", !inDetails && "flex-1 p-1")}>
      <AvatarChannel channel={channel}>
        <CustomerAvatar name={contact.name} channel={channel} seed={contact.id} size={inDetails ? "lg" : "md"} />
      </AvatarChannel>
      <div className="min-w-0">
        <p className={nameClassName ?? "truncate text-[15px] font-bold leading-tight tracking-tight lg:text-lg lg:font-semibold"} title={contact.name}>
          {contact.name}
        </p>
        {inDetails ? (
          contact.phone && <p className="mt-1 text-xs tabular-nums text-text-2">{formatPhone(contact.phone)}</p>
        ) : (
          <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-2">
            {!contact.phone && !accountName && <span>{CHANNEL_LABEL[channel]}</span>}
            {contact.phone && <span className="whitespace-nowrap tabular-nums">{formatPhone(contact.phone)}</span>}
            {contact.phone && accountName && <span aria-hidden className="text-text-3">·</span>}
            {accountName && <span className="min-w-0 break-words text-text-3">{accountName}</span>}
          </p>
        )}
      </div>
    </div>
  );
}
