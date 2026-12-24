import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="size-4 fill-primary-foreground">
        <path d="M8 5v14l11-7z" />
      </svg>
    </span>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      <span className="font-display text-sm font-semibold tracking-tight">AI Video Creator</span>
    </span>
  );
}
