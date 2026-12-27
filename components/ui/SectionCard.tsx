import type { ReactNode } from "react";

export function SectionCard({
  title,
  description,
  action,
  children,
  bleed = false,
  className = "",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  bleed?: boolean;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-line bg-card shadow-[0_1px_2px_rgba(22,53,40,0.04)] ${className}`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-ink">{title}</h2>
          {description ? <p className="mt-1 text-sm text-muted">{description}</p> : null}
        </div>
        {action}
      </div>
      <div className={bleed ? undefined : "p-5"}>{children}</div>
    </section>
  );
}
