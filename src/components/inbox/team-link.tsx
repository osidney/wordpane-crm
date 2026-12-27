"use client";

import { Users } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import styles from "./conversation-list.module.css";
import { useTeamFeed } from "./team-feed";

export function TeamLink() {
  const { data: unread } = useTeamFeed<number>("?summary=1");
  return (
    <Link href="/inbox/equipe" title="Conversas da equipe"
      aria-label={unread ? `Equipe, ${unread} ${unread === 1 ? "mensagem não lida" : "mensagens não lidas"}` : "Equipe"}
      className={cn(buttonVariants({ variant: "outline" }), "relative px-2.5 sm:px-3.5")}>
      <Users size={17} aria-hidden />
      <span className="hidden min-[425px]:inline">Equipe</span>
      {!!unread && <span className={cn(styles.unreadCount, "max-[424px]:absolute max-[424px]:-right-1.5 max-[424px]:-top-1.5")}>
        {unread > 99 ? "99+" : unread}
      </span>}
    </Link>
  );
}
