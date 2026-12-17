import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const button = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-lg font-medium transition-[background,color,border,box-shadow,opacity] duration-150 ease-out disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-fg text-bg shadow-sm hover:opacity-90",
        accent: "bg-accent text-accent-fg shadow-sm hover:brightness-95",
        secondary: "border border-line bg-panel text-fg shadow-sm hover:border-line-strong hover:bg-subtle",
        ghost: "text-fg-2 hover:bg-hover hover:text-fg",
        danger: "bg-danger text-white shadow-sm hover:opacity-90",
        "danger-ghost": "text-danger-ink hover:bg-danger-soft",
      },
      size: {
        xs: "h-6 rounded-md px-2 text-[12px] [&_svg]:size-3.5",
        sm: "h-7 px-2.5 text-[13px] [&_svg]:size-3.5",
        md: "h-8 px-3 text-[13px]",
        lg: "h-10 px-4 text-[14px]",
        icon: "size-7 [&_svg]:size-4",
        "icon-sm": "size-6 rounded-md [&_svg]:size-3.5",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof button> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = "button", ...props }, ref) => (
  <button ref={ref} type={type} className={cn(button({ variant, size }), className)} {...props} />
));
Button.displayName = "Button";
