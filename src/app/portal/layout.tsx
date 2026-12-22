import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./portal.css";
import "./workspace.css";

export const metadata: Metadata = {
  title: "Portal do cliente",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
