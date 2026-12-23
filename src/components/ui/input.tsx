import { MaskedInput, type Mask } from "./masked-input";
import { cn } from "@/lib/utils";

export function Input({
  className,
  mask,
  ...props
}: React.ComponentPropsWithRef<"input"> & { mask?: Mask }) {
  const classes = cn(
    "flex h-10 w-full rounded-[.625rem] border border-input bg-background px-3 py-1 text-sm transition-[border-color,box-shadow] placeholder:text-text-3 focus-visible:border-brand focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-soft disabled:cursor-not-allowed disabled:opacity-50",
    className
  );
  if (mask || props.type === "tel") return <MaskedInput className={classes} mask={mask} {...props} />;
  return <input className={classes} {...props} />;
}
