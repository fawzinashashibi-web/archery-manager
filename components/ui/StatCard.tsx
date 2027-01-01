export function StatCard({
  label,
  value,
  detail,
  trend,
}: {
  label: string;
  value: string;
  detail: string;
  trend?: { text: string; positive: boolean };
}) {
  return (
    <article className="rounded-2xl border border-line bg-card px-5 py-4 shadow-[0_1px_2px_rgba(22,53,40,0.04)]">
      <p className="text-sm text-muted">{label}</p>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-ink tabular-nums">{value}</p>
      <p className="mt-2 text-sm text-muted">
        {trend ? (
          <span className={`mr-2 font-medium ${trend.positive ? "text-forest" : "text-gold"}`}>
            {trend.text}
          </span>
        ) : null}
        {detail}
      </p>
    </article>
  );
}
