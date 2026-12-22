"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { reviewWarnings } from "@/server/marketing/community-actions";
import s from "./marketing.module.css";
export function CommunityDay() {
  const [rows, set] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    reviewWarnings()
      .then((v) => {
        if (live) set(v);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  if (!rows.length) return null;
  return (
    <Link className={s.card} href="/marketing?section=reviews">
      <strong>Reputação digital · Google</strong>
      {rows.map((x, i) => (
        <span key={i}>{x}</span>
      ))}
      <span className="text-brand-text">Revisar avaliações →</span>
    </Link>
  );
}
