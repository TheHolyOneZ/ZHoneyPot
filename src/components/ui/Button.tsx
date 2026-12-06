import { forwardRef } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "quiet-danger";
type Size = "sm" | "md" | "lg" | "icon";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  busy?: boolean;
  icon?: ReactNode;
}

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-honey text-honey-ink font-semibold hover:brightness-[1.06] active:brightness-95 shadow-[inset_0_-1px_0_rgb(0_0_0/0.18)]",
  secondary: "bg-raised text-ink border border-line hover:border-line-strong hover:bg-surface",
  ghost: "text-ink-2 hover:text-ink hover:bg-raised",
  danger: "bg-sting text-white font-semibold hover:brightness-110 active:brightness-95",
  "quiet-danger": "text-ink-2 hover:text-sting-text hover:bg-sting-wash",
};

const SIZE: Record<Size, string> = {
  sm: "h-7 px-2.5 text-[12.5px] gap-1.5 rounded-sm",
  md: "h-9 px-3.5 text-ui gap-2 rounded-sm",
  lg: "h-11 px-5 text-sm gap-2 rounded-md",
  icon: "h-8 w-8 justify-center rounded-sm",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "secondary", size = "md", busy, icon, className, children, disabled, ...rest }, ref) => (
    <button
      ref={ref}
      disabled={disabled || busy}
      className={cn(
        "inline-flex shrink-0 select-none items-center whitespace-nowrap font-medium",
        "transition-[background-color,border-color,color,filter,transform] duration-150",
        "active:translate-y-px disabled:pointer-events-none disabled:opacity-45",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
      {...rest}
    >
      {busy ? <LoaderCircle className="h-4 w-4 animate-spin" strokeWidth={2} /> : icon}
      {children}
    </button>
  ),
);
Button.displayName = "Button";
