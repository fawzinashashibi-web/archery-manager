import type { ReactNode } from "react";

const tones = {
  neutral: "bg-paper text-muted ring-1 ring-line",
  positive: "bg-forest-soft text-forest",
  warning: "bg-gold-soft text-gold",
} as const;

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}
