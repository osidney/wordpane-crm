import { BRAND_ASSETS, isWordPaneName } from "@/lib/brand";
import type { Branding } from "@/lib/branding";
import { faviconHref, faviconInitial } from "@/lib/favicon";
import { cn } from "@/lib/utils";

export type BrandingMark = Pick<Branding, "name" | "accent" | "favicon" | "logo">;

export function BrandTile({
  branding,
  className,
}: {
  branding: BrandingMark;
  className?: string;
}) {
  const wordpane = !branding.logo && !branding.favicon && isWordPaneName(branding.name);
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center overflow-hidden text-brand-fg",
        !wordpane && "brand-tile",
        className,
      )}
      aria-hidden
    >
      {wordpane || branding.favicon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={wordpane ? `${BRAND_ASSETS}/symbol.png` : faviconHref(branding)}
          alt=""
          className={
            wordpane
              ? "h-auto w-[90%] object-contain"
              : "h-full w-full object-contain"
          }
        />
      ) : (
        <span className="font-bold leading-none">
          {faviconInitial(branding.name)}
        </span>
      )}
    </span>
  );
}

export function BrandLogo({
  branding,
  size = "md",
  className,
}: {
  branding: BrandingMark;
  size?: "md" | "lg";
  className?: string;
}) {
  if (branding.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={`/api/branding/favicon?asset=logo&v=${branding.logo.version}`}
        alt={branding.name}
        className={cn("max-w-full object-contain object-left", size === "lg" ? "h-14 w-52" : "h-10 w-36", className)}
      />
    );
  }
  if (isWordPaneName(branding.name) && !branding.favicon) {
    return (
      <span
        className={cn(
          "inline-block max-w-full",
          size === "lg" ? "w-52" : "w-36",
          className,
        )}
      >
        <span className="sr-only">{branding.name}</span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`${BRAND_ASSETS}/logo-light.png`}
          alt=""
          width="1136"
          height="147"
          className="wordpane-logo-light h-auto w-full"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`${BRAND_ASSETS}/logo-dark.webp`}
          alt=""
          width="420"
          height="54"
          className="wordpane-logo-dark h-auto w-full"
        />
      </span>
    );
  }
  return (
    <span className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <BrandTile
        branding={branding}
        className={
          size === "lg"
            ? "h-11 w-11 rounded-[13px] text-[22px]"
            : "h-[30px] w-[30px] rounded-[9px] text-[15px]"
        }
      />
      <span
        className={cn(
          "truncate font-[750] leading-none tracking-tight",
          size === "lg" ? "text-[26px]" : "text-[17px]",
        )}
      >
        {branding.name}
      </span>
    </span>
  );
}
