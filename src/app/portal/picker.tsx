"use client";

import { useRouter } from "next/navigation";
import { Menu } from "lucide-react";

export function PortalPicker({
  active,
  options,
}: {
  active: string;
  options: { label: string; url: string }[];
}) {
  const router = useRouter();
  return (
    <label className="portal-picker">
      <Menu aria-hidden size={18} />
      <select
        aria-label="Seção do portal"
        value={active}
        onChange={(e) => {
          if (options.some((item) => item.url === e.target.value)) router.push(e.target.value);
        }}
      >
        {options.map(({ label, url }) => (
          <option key={url} value={url}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
