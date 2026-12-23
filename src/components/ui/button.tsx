import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Botones, como los `.btn` de vocerocrm.com: semibold, apretados y
 * con un leve levantamiento al pasar el cursor. El principal lleva el acento
 * white-label; el `outline` es el fantasma de la landing (borde fino que se
 * oscurece al pasar).
 *
 * Sin modificadores de opacidad (`bg-primary/90`): Tailwind 3 no sabe
 * aplicarlos a un color `var(--x)` y descarta la regla en silencio.
 */
// Exportado para pintar un <Link> como botón (la guía de inicio): un botón
// que navega es un enlace, y un enlace no puede ser un <button>.
export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[.625rem] text-[.8125rem] font-[620] tracking-[-.015em] transition-[color,background-color,border-color,transform,box-shadow] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-brand-hover",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
        outline:
          "border border-border-strong bg-background text-foreground hover:bg-subtle hover:border-brand-text",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        destructive:
          "bg-destructive text-destructive-foreground shadow-sm hover:opacity-90",
      },
      size: {
        default: "h-10 px-3.5 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-6",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof buttonVariants>;

export function Button({ className, variant, size, ...props }: ButtonProps) {
  return (
    <button
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
