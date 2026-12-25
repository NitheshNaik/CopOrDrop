import { cn } from "@/lib/utils";

/**
 * One header for every page: the serif title, a short description under it, and the page's
 * actions on the right, aligned to the bottom of the text block.
 */
export function PageHeader({
  title,
  id,
  description,
  titleAside,
  actions,
  children,
  className,
}: {
  title: string;
  id?: string;
  description?: React.ReactNode;
  /** Small text beside the title, on its baseline (e.g. a count). */
  titleAside?: React.ReactNode;
  actions?: React.ReactNode;
  /** Extra lines under the description (status, narrative). */
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("flex flex-wrap items-end justify-between gap-x-8 gap-y-4", className)}>
      <div className="grid max-w-2xl min-w-0 gap-3">
        {titleAside ? (
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <h1 id={id} className="display text-5xl text-balance lg:text-6xl">
              {title}
            </h1>
            {titleAside}
          </div>
        ) : (
          <h1 id={id} className="display text-5xl text-balance lg:text-6xl">
            {title}
          </h1>
        )}
        {description && <p className="text-sm text-pretty text-muted-foreground">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </header>
  );
}
