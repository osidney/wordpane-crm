"use client";

import { Headset } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import styles from "./conversation-list.module.css";
import { useSupportFeed, type Summary } from "./support-feed";

export function SupportLink() {
  const { data } = useSupportFeed<Summary>("?summary=1");
  if (data?.active !== true || !Number.isSafeInteger(data.open) || data.open < 0 || typeof data.canReply !== "boolean") return null;
  const { open } = data;
  return <Link href="/inbox/suporte" title="Suporte WordPane" prefetch={false}
    aria-label={"Suporte WordPane, " + open + (open === 1 ? " chamado aberto" : " chamados abertos")}
    className={cn(buttonVariants({ variant: "outline" }), "relative px-2.5 sm:px-3.5")}>
    <Headset size={17} aria-hidden />
    <span className="hidden md:inline">Suporte</span>
    {open > 0 && <span className={cn(styles.unreadCount, "max-md:absolute max-md:-right-1.5 max-md:-top-1.5")}>
      {open > 99 ? "99+" : open}
    </span>}
  </Link>;
}
