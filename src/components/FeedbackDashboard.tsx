import { AlertCircle, Star, ThumbsDown, ThumbsUp, TrendingUp } from 'lucide-react';
import { FeedbackStats } from '../types.ts';

interface FeedbackDashboardProps {
  stats: FeedbackStats | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
}

export function FeedbackDashboard({ stats, loading, error, onRetry }: FeedbackDashboardProps) {
  if (loading && !stats) {
    return (
      <section className="mt-8 rounded-xl border border-[#E6E2DA] bg-white p-6">
        <div className="h-5 w-48 animate-pulse rounded bg-[#F2F0EB]" />
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg bg-[#F2F0EB]" />
          ))}
        </div>
      </section>
    );
  }

  if (error && !stats) {
    return (
      <section className="mt-8 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-6 text-sm text-[#991B1B]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Failed to load feedback analytics: {error}
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="cursor-pointer rounded-lg border border-[#991B1B]/30 bg-white px-3 py-1.5 text-xs font-medium hover:border-[#991B1B]"
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  if (!stats) return null;

  const maxHelpful = Math.max(...stats.products.map((p) => p.helpful), 1);
  const cards = [
    {
      label: 'Total Feedback',
      value: String(stats.total),
      hint: 'stored submissions',
      icon: TrendingUp,
    },
    {
      label: 'Helpful',
      value: String(stats.helpful),
      hint: 'positive signals',
      icon: ThumbsUp,
    },
    {
      label: 'Not Helpful',
      value: String(stats.notHelpful),
      hint: 'negative signals',
      icon: ThumbsDown,
    },
    {
      label: 'Positive',
      value: `${stats.positivePercent}%`,
      hint: 'helpful / total',
      icon: TrendingUp,
    },
    {
      label: 'Avg Rating',
      value: stats.averageRating == null ? '—' : stats.averageRating.toFixed(1),
      hint: 'optional 1–5 stars',
      icon: Star,
    },
  ];

  return (
    <section className="mt-8 rounded-xl border border-[#E6E2DA] bg-white p-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#E6E2DA] pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#141413]">
            Recommendation Feedback & Accuracy Tracker
          </h2>
          <p className="mt-1 text-sm text-[#57534E]">
            Calculated only from feedback saved in SQLite. Helpful and Not Helpful signals apply a ranking adjustment capped at ±5%.
          </p>
        </div>
        {loading && <span className="text-xs text-[#78716C]">Refreshing…</span>}
      </div>

      {stats.total === 0 ? (
        <div className="mt-6 rounded-lg border border-dashed border-[#E6E2DA] bg-[#FAF9F6] p-8 text-center">
          <p className="font-display text-base font-semibold text-[#141413]">No feedback yet</p>
          <p className="mt-1 text-sm text-[#57534E]">
            Use the Helpful / Not Helpful controls on any recommendation card to start tracking accuracy.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {cards.map((card) => {
              const Icon = card.icon;
              return (
                <div key={card.label} className="rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] p-4">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#78716C]">
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {card.label}
                  </div>
                  <div className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#141413]">
                    {card.value}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#78716C]">{card.hint}</div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-lg border border-[#E6E2DA] p-4">
              <div className="flex items-center justify-between text-xs font-medium text-[#57534E]">
                <span>Positive feedback rate</span>
                <span className="font-mono tabular-nums text-[#141413]">{stats.positivePercent}%</span>
              </div>
              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#F2F0EB]">
                <div
                  className="h-full rounded-full bg-[#166534] transition-all duration-300"
                  style={{ width: `${stats.positivePercent}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-[#78716C]">
                <span>{stats.helpful} helpful</span>
                <span>{stats.notHelpful} not helpful</span>
              </div>
            </div>

            <div className="rounded-lg border border-[#E6E2DA] p-4">
              <h3 className="text-xs font-semibold text-[#57534E]">Most-liked recommendations</h3>
              {stats.products.length === 0 ? (
                <p className="mt-3 text-xs text-[#78716C]">No item-level feedback to display.</p>
              ) : (
                <div className="mt-3 space-y-3">
                  {stats.products.slice(0, 5).map((product) => (
                    <div key={product.productId}>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-medium text-[#141413]">{product.productName}</span>
                        <span className="font-mono tabular-nums text-[#57534E]">
                          {product.helpful}/{product.total}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#F2F0EB]">
                        <div
                          className="h-full rounded-full bg-[#9A3412] transition-all duration-300"
                          style={{ width: `${(product.helpful / maxHelpful) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
