import { AlertCircle } from 'lucide-react';
import type { ReactNode } from 'react';

interface SectionHeadingProps {
  id?: string;
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function SectionHeading({ id, eyebrow, title, description, action }: SectionHeadingProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-[#E6E2DA] pb-5 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {eyebrow && (
          <p className="text-[11px] font-semibold tracking-[0.14em] text-[#9A3412] uppercase">
            {eyebrow}
          </p>
        )}
        <h2
          id={id}
          className="mt-1.5 font-display text-2xl font-semibold tracking-tight text-balance text-[#141413] sm:text-3xl"
        >
          {title}
        </h2>
        {description && (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#57534E]">{description}</p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  actionLabel?: string;
  actionIcon?: ReactNode;
  onAction?: () => void;
  compact?: boolean;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center rounded-2xl border border-dashed border-[#E6E2DA] bg-[#FAF9F6] px-5 text-center ${
        compact ? 'py-10' : 'py-14 sm:py-16'
      }`}
    >
      {icon && (
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-[#A8A29E] shadow-xs">
          {icon}
        </div>
      )}
      <h3 className="mt-4 font-display text-lg font-semibold text-[#141413]">{title}</h3>
      {description && (
        <p className="mt-2 max-w-md text-sm leading-relaxed text-[#78716C]">{description}</p>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 min-h-10 cursor-pointer rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-medium text-[#FAF9F6] transition-colors duration-150 hover:bg-[#9A3412]"
        >
          {actionLabel}
          {actionIcon}
        </button>
      )}
    </div>
  );
}

interface ErrorPanelProps {
  title?: string;
  message?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}

export function ErrorPanel({
  title = 'Something went wrong.',
  message,
  onRetry,
  retryLabel = 'Retry',
  className = 'mt-6',
}: ErrorPanelProps) {
  return (
    <div
      role="alert"
      className={`${className} rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-5 text-sm text-[#991B1B] sm:p-6`}
    >
      <p className="inline-flex items-center gap-2 font-medium">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {title}
      </p>
      {message && <p className="mt-2 leading-relaxed">{message}</p>}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-4 min-h-10 cursor-pointer rounded-lg border border-[#991B1B]/40 bg-white px-4 py-2 text-xs font-medium text-[#991B1B] transition-colors hover:bg-[#FECACA]/40"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}

const SKELETON_COLUMNS = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-2 lg:grid-cols-3',
  4: 'sm:grid-cols-2 lg:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
} as const;

interface SkeletonGridProps {
  count?: number;
  columns?: keyof typeof SKELETON_COLUMNS;
  label?: string;
  className?: string;
  compact?: boolean;
}

export function SkeletonGrid({
  count = 3,
  columns = 3,
  label = 'Loading content',
  className = 'mt-6',
  compact = false,
}: SkeletonGridProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`grid grid-cols-1 gap-4 sm:gap-5 ${SKELETON_COLUMNS[columns]} ${className}`}
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={`animate-pulse rounded-2xl border border-[#E6E2DA] bg-[#F2F0EB] ${
            compact ? 'h-28' : 'h-80 sm:h-96'
          }`}
        />
      ))}
      <span className="sr-only">{label}</span>
    </div>
  );
}
