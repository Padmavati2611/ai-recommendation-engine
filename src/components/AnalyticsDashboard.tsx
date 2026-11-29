import {
  Heart,
  LayoutGrid,
  MessageCircle,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { FeedbackDashboard } from './FeedbackDashboard.tsx';
import { EmptyState, ErrorPanel, SectionHeading, SkeletonGrid } from './ui.tsx';
import type { AnalyticsSummary, FeedbackStats } from '../types.ts';

interface AnalyticsDashboardProps {
  analytics: AnalyticsSummary | null;
  loading: boolean;
  error: string | null;
  feedbackStats: FeedbackStats | null;
  feedbackLoading: boolean;
  feedbackError: string | null;
  onRefresh: () => void;
  onRefreshFeedback: () => void;
  onNavigateToStorefront: (anchor?: string) => void;
  onOpenCart: () => void;
  onOpenAssistant: () => void;
}

export function AnalyticsDashboard({
  analytics,
  loading,
  error,
  feedbackStats,
  feedbackLoading,
  feedbackError,
  onRefresh,
  onRefreshFeedback,
  onNavigateToStorefront,
  onOpenCart,
  onOpenAssistant,
}: AnalyticsDashboardProps) {
  if (loading && !analytics) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <SkeletonGrid count={4} columns={4} compact label="Loading analytics metrics" />
      </section>
    );
  }

  if (error) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
        <ErrorPanel
          title="Failed to load analytics."
          message={error}
          onRetry={onRefresh}
          className="mt-0"
        />
      </section>
    );
  }

  if (!analytics) return null;

  const maxCatInteractions = Math.max(
    ...analytics.popularCategories.map((c) => c.interactions),
    1,
  );

  const shortcuts = [
    {
      label: 'Storefront',
      hint: 'Hero and persona switcher',
      icon: Sparkles,
      action: () => onNavigateToStorefront('top'),
    },
    {
      label: 'For You',
      hint: 'Personalized recommendations',
      icon: TrendingUp,
      action: () => onNavigateToStorefront('for-you'),
    },
    {
      label: 'Catalogue',
      hint: 'Search, filter and sort',
      icon: LayoutGrid,
      action: () => onNavigateToStorefront('catalog'),
    },
    {
      label: 'Feed',
      hint: 'Popular, recent and similar',
      icon: Sparkles,
      action: () => onNavigateToStorefront('feed'),
    },
    {
      label: 'Wishlist',
      hint: 'Saved products',
      icon: Heart,
      action: () => onNavigateToStorefront('wishlist'),
    },
    {
      label: 'Cart',
      hint: 'Review and purchase',
      icon: ShoppingBag,
      action: onOpenCart,
    },
    {
      label: 'Assistant',
      hint: 'Ask about products',
      icon: MessageCircle,
      action: onOpenAssistant,
    },
    {
      label: 'API Docs',
      hint: 'Open REST API reference',
      icon: LayoutGrid,
      action: () => window.open('/docs', '_blank', 'noopener,noreferrer'),
    },
  ];

  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <SectionHeading
        eyebrow="Dashboard"
        title="Evaluation & Analytics Dashboard"
        description="Live telemetry and offline Leave-One-Out evaluation computed directly from stored user interactions and recommendation requests."
        action={
          <>
            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center rounded-lg border border-[#E6E2DA] bg-white px-4 py-2 text-xs font-medium text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap"
            >
              Open API Docs
            </a>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#2C2C2A] whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Refresh Metrics
            </button>
          </>
        }
      />

      <div className="mt-6 rounded-xl border border-[#E6E2DA] bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-[#141413]">
            Feature shortcuts
          </h2>
          <span className="text-xs text-[#78716C]">Every feature is one click away</span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shortcuts.map(({ label, hint, icon: Icon, action }) => (
            <button
              key={label}
              type="button"
              onClick={action}
              className="flex min-h-24 cursor-pointer flex-col items-start gap-2 rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] p-3 text-left transition-colors duration-150 hover:border-[#141413] hover:bg-white"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#F2F0EB] text-[#9A3412]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="text-xs font-medium text-[#141413]">{label}</span>
              <span className="text-[11px] leading-snug text-[#78716C]">{hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E6E2DA] bg-white p-5">
          <div className="text-xs font-medium text-[#78716C]">Catalog & Users</div>
          <div className="mt-2 font-mono text-xl font-semibold tabular-nums sm:text-2xl text-[#141413]">
            {analytics.totalProducts} products
          </div>
          <div className="mt-1 text-xs tabular-nums text-[#57534E]">
            {analytics.activeUsers} active of {analytics.totalUsers} profiles
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E2DA] bg-white p-5">
          <div className="text-xs font-medium text-[#78716C]">Tracked Interactions</div>
          <div className="mt-2 font-mono text-xl font-semibold tabular-nums sm:text-2xl text-[#141413]">
            {analytics.totalInteractions}
          </div>
          <div className="mt-1 text-xs tabular-nums text-[#57534E]">
            {analytics.recommendationRequests} recommendation requests
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E2DA] bg-white p-5">
          <div className="text-xs font-medium text-[#78716C]">Recommendation CTR</div>
          <div className="mt-2 font-mono text-xl font-semibold tabular-nums sm:text-2xl text-[#9A3412]">
            {analytics.recommendationCtr}%
          </div>
          <div className="mt-1 text-xs tabular-nums text-[#57534E]">
            Cache hit rate: {analytics.cacheHitRate}% ({analytics.cacheHits} hits)
          </div>
        </div>

        <div className="rounded-xl border border-[#E6E2DA] bg-white p-5">
          <div className="text-xs font-medium text-[#78716C]">
            Precision@{analytics.evaluation.k} / Recall@{analytics.evaluation.k}
          </div>
          <div className="mt-2 font-mono text-xl font-semibold tabular-nums sm:text-2xl text-[#16A34A]">
            {analytics.evaluation.precisionAtK}% / {analytics.evaluation.recallAtK}%
          </div>
          <div className="mt-1 text-xs tabular-nums text-[#57534E]">
            Coverage: {analytics.evaluation.catalogCoverage}% of catalog
          </div>
        </div>
      </div>

      {/* Evaluation Methodology + Category Distribution */}
      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
        <div className="rounded-xl border border-[#E6E2DA] bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-[#141413]">
            How Evaluation Metrics Are Calculated
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
            {analytics.evaluation.methodology}
          </p>

          <dl className="mt-5 divide-y divide-[#F0EDE6] text-sm">
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="font-medium text-[#141413]">Precision@{analytics.evaluation.k}</dt>
              <dd className="text-right text-[#57534E]">
                <span className="font-mono font-semibold tabular-nums text-[#141413]">
                  {analytics.evaluation.precisionAtK}%
                </span>
                <div className="text-xs text-[#78716C]">Relevant items in Top-{analytics.evaluation.k} / {analytics.evaluation.k}</div>
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="font-medium text-[#141413]">Recall@{analytics.evaluation.k}</dt>
              <dd className="text-right text-[#57534E]">
                <span className="font-mono font-semibold tabular-nums text-[#141413]">
                  {analytics.evaluation.recallAtK}%
                </span>
                <div className="text-xs text-[#78716C]">Share of held-out target items retrieved in Top-{analytics.evaluation.k}</div>
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="font-medium text-[#141413]">Catalog Coverage</dt>
              <dd className="text-right text-[#57534E]">
                <span className="font-mono font-semibold tabular-nums text-[#141413]">
                  {analytics.evaluation.catalogCoverage}%
                </span>
                <div className="text-xs text-[#78716C]">Unique products surfaced across all active user recommendations</div>
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-3">
              <dt className="font-medium text-[#141413]">Hybrid Scoring Formula</dt>
              <dd className="text-right font-mono text-xs text-[#57534E]">
                0.35 TF-IDF + 0.30 Semantic + 0.25 Collab + 0.10 Pop
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-xl border border-[#E6E2DA] bg-white p-6">
          <h2 className="font-display text-lg font-semibold text-[#141413]">
            Popular Categories & Signal Mix
          </h2>
          <div className="mt-4 space-y-4">
            {analytics.popularCategories.map((cat) => (
              <div key={cat.category}>
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-[#141413]">{cat.category}</span>
                  <span className="font-mono text-xs tabular-nums text-[#57534E]">
                    {cat.interactions} events · {cat.sharePercent}%
                  </span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#F2F0EB]">
                  <div
                    className="h-full rounded-full bg-[#141413] transition-all duration-300"
                    style={{ width: `${(cat.interactions / maxCatInteractions) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="mt-6 border-t border-[#E6E2DA] pt-5">
            <h3 className="text-xs font-semibold text-[#78716C]">Interactions by Action Type</h3>
            <div className="mt-3 grid grid-cols-2 gap-2 text-center sm:grid-cols-3 lg:grid-cols-6">
              {Object.entries(analytics.interactionBreakdown).map(([type, count]) => (
                <div key={type} className="rounded-lg bg-[#FAF9F6] p-2.5">
                  <div className="font-mono text-lg font-semibold tabular-nums text-[#141413]">
                    {count}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#57534E]">{type}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <FeedbackDashboard
        stats={feedbackStats}
        loading={feedbackLoading}
        error={feedbackError}
        onRetry={onRefreshFeedback}
      />

      <div className="mt-8 rounded-xl border border-[#E6E2DA] bg-white">
        <div className="border-b border-[#E6E2DA] px-4 py-4 sm:px-6">
          <h2 className="font-display text-lg font-semibold text-[#141413]">
            Recent User Interactions
          </h2>
        </div>

        {analytics.recentInteractions.length === 0 ? (
          <EmptyState
            compact
            title="No interactions yet"
            description="Browse the catalogue or interact with a product to populate this live stream."
          />
        ) : (
          <>
            <div className="divide-y divide-[#F0EDE6] sm:hidden">
              {analytics.recentInteractions.map((row) => (
                <div key={row.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 font-medium text-[#141413] break-words">
                      {row.productName}
                    </span>
                    <span className="shrink-0 rounded-md bg-[#F2F0EB] px-2 py-1 font-mono text-[11px] text-[#9A3412]">
                      {row.interactionType}
                    </span>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-[#57534E]">
                    <dt className="font-medium text-[#78716C]">User</dt>
                    <dd className="truncate font-mono text-right text-[#141413]">{row.userId}</dd>
                    <dt className="font-medium text-[#78716C]">Source</dt>
                    <dd className="truncate text-right">{row.source}</dd>
                    <dt className="font-medium text-[#78716C]">Time</dt>
                    <dd className="font-mono text-right tabular-nums">
                      {new Date(row.timestamp).toLocaleString()}
                    </dd>
                  </dl>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#E6E2DA] bg-[#FAF9F6] text-xs font-medium text-[#78716C]">
                  <tr>
                    <th className="px-6 py-3">User ID</th>
                    <th className="px-6 py-3">Product</th>
                    <th className="px-6 py-3">Action</th>
                    <th className="px-6 py-3">Source</th>
                    <th className="px-6 py-3 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EDE6]">
                  {analytics.recentInteractions.map((row) => (
                    <tr key={row.id} className="hover:bg-[#FAF9F6]">
                      <td className="px-6 py-3 font-mono text-xs text-[#141413]">{row.userId}</td>
                      <td className="px-6 py-3 font-medium text-[#141413]">{row.productName}</td>
                      <td className="px-6 py-3 font-mono text-xs text-[#9A3412]">
                        {row.interactionType}
                      </td>
                      <td className="px-6 py-3 text-xs text-[#57534E]">{row.source}</td>
                      <td className="px-6 py-3 text-right font-mono text-xs tabular-nums text-[#78716C]">
                        {new Date(row.timestamp).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
