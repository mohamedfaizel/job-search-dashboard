export type Stat = {
  label: string;
  value: string;
  /** A short extra line, shown small after the label. */
  note?: string;
  /** Red when something needs a look. */
  bad?: boolean;
};

/**
 * One compact row of counts for the Admin tabs (Overview, Queues, Key pool), instead of four big
 * cards. Each count is a number and its label on one line, with an optional small note.
 */
export function StatStrip({ stats }: { stats: Stat[] }) {
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-slate-200 bg-white lg:grid-cols-4">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex flex-wrap items-baseline gap-x-1.5 border-slate-100 px-4 py-2.5 not-first:border-l max-lg:[&:nth-child(3)]:border-l-0 max-lg:[&:nth-child(n+3)]:border-t"
        >
          {/* The number reads first on screen; the label stays first for screen readers. */}
          <dt className="order-2 text-sm text-slate-700">{stat.label}</dt>
          <dd
            className={`order-1 text-lg font-bold tabular-nums ${stat.bad ? 'text-red-700' : 'text-slate-900'}`}
          >
            {stat.value}
          </dd>
          {stat.note && (
            <dd className="order-3 w-full truncate text-xs text-slate-500" data-tip={stat.note}>
              {stat.note}
            </dd>
          )}
        </div>
      ))}
    </dl>
  );
}
