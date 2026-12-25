import { cn } from "@/lib/utils";

/**
 * One header for every page: the serif title, a short description under it, and the page's
 * actions on the right, aligned to the bottom of the text block.
 */
export function PageHeader({
  title,
  id,
  description,
  actions,
  children,
  className,
  size = "lg",
}: {
  title: string;
  /** "md" for a title in a narrow column. */
  size?: "lg" | "md";
  id?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  /** Extra lines under the description (status, narrative). */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-8 gap-y-4", className)}>
      <div className="grid max-w-2xl min-w-0 gap-3">
        <h1 id={id} className={cn("display text-balance", size === "lg" ? "text-5xl lg:text-6xl" : "text-4xl")}>
          {title}
        </h1>
        {description && <p className="text-sm text-pretty text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
