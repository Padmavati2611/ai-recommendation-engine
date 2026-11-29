import { Heart, Info, Plus, Star } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { InteractionSource, InteractionType, Product, ScoreBreakdown } from '../types.ts';
import { formatINR } from '../utils/currency.ts';

interface ProductCardProps {
  product: Product;
  source: InteractionSource;
  explanation?: string;
  score?: number;
  breakdown?: ScoreBreakdown;
  isWishlisted?: boolean;
  feedback?: ReactNode;
  onSelect: (product: Product, source: InteractionSource) => void;
  onToggleWishlist: (product: Product, source: InteractionSource) => void;
  onInteract: (
    product: Product,
    type: InteractionType,
    source: InteractionSource,
  ) => Promise<boolean>;
}

export function ProductCard({
  product,
  source,
  explanation,
  score,
  breakdown,
  isWishlisted = false,
  feedback,
  onSelect,
  onToggleWishlist,
  onInteract,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);

  return (
    <article className="group flex flex-col justify-between overflow-hidden rounded-xl border border-[#E6E2DA] bg-white transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_-14px_rgba(20,20,19,0.18)]">
      <div>
        <div className="relative aspect-4/3 w-full overflow-hidden rounded-t-xl bg-[#F2F0EB]">
          <button
            type="button"
            onClick={() => onSelect(product, source)}
            aria-label={`Open ${product.name} details`}
            className="block h-full w-full cursor-pointer"
          >
            {!imgError ? (
              <img
                src={product.image}
                alt={product.name}
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                onError={() => setImgError(true)}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
            ) : (
              <span className="flex h-full w-full flex-col items-center justify-center bg-[#EDEAE3] px-4 text-center">
                <span className="font-display text-base font-semibold text-[#141413]">
                  {product.name}
                </span>
                <span className="mt-1 text-xs text-[#78716C]">{product.category}</span>
              </span>
            )}
          </button>

          <button
            type="button"
            aria-label={
              isWishlisted
                ? `Remove ${product.name} from wishlist`
                : `Add ${product.name} to wishlist`
            }
            aria-pressed={isWishlisted}
            onClick={(e) => {
              e.stopPropagation();
              onToggleWishlist(product, source);
            }}
            className={`absolute right-3 top-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] ${
              isWishlisted
                ? 'border-[#9A3412] bg-[#9A3412] text-white hover:bg-[#7C2D12]'
                : 'border-[#E6E2DA] bg-white/95 text-[#141413] hover:border-[#9A3412] hover:text-[#9A3412]'
            }`}
          >
            <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
          </button>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 text-xs text-[#78716C]">
            <div className="flex items-center gap-1.5 truncate">
              <span>{product.category}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#44403C]">
                <Star className="h-3 w-3 fill-[#B45309] text-[#B45309]" aria-hidden="true" />
                {product.rating.toFixed(1)}
              </span>
              {product.stockStatus === 'Limited Run' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#9A3412] font-medium">Limited Run</span>
                </>
              )}
            </div>

            {typeof score === 'number' && breakdown && (
              <button
                type="button"
                onClick={() => setShowBreakdown((prev) => !prev)}
                title="View recommendation score breakdown"
                aria-expanded={showBreakdown}
                aria-controls={`breakdown-${product.id}`}
                 className="inline-flex min-h-9 cursor-pointer items-center gap-1 font-mono text-xs font-medium tabular-nums text-[#9A3412] hover:underline shrink-0"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                {Math.round(score * 100)}% match
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onSelect(product, source)}
            className="mt-2 block text-left font-display text-lg font-semibold leading-snug text-[#141413] hover:text-[#9A3412] transition-colors cursor-pointer"
          >
            {product.name}
          </button>

          {explanation ? (
            <p className="mt-2 text-sm leading-relaxed text-[#57534E]">{explanation}</p>
          ) : (
            <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#57534E]">
              {product.description}
            </p>
          )}

          {feedback}

          {showBreakdown && breakdown && (
            <div id={`breakdown-${product.id}`} className="mt-3 border-t border-[#E6E2DA] pt-3 text-xs text-[#57534E]">
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono tabular-nums">
                <div className="flex justify-between">
                  <span>Content</span>
                  <span>{Math.round(breakdown.contentScore * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Semantic</span>
                  <span>{Math.round(breakdown.semanticScore * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Collab</span>
                  <span>{Math.round(breakdown.collaborativeScore * 100)}%</span>
                </div>
                <div className="flex justify-between">
                  <span>Popular</span>
                  <span>{Math.round(breakdown.popularityScore * 100)}%</span>
                </div>
                {typeof breakdown.feedbackAdjustment === 'number' && (
                  <div className="col-span-2 flex justify-between">
                    <span>Feedback</span>
                    <span>{breakdown.feedbackAdjustment > 0 ? '+' : ''}{Math.round(breakdown.feedbackAdjustment * 100)}%</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F0EDE6] px-4 py-3.5 sm:px-5">
        <span className="font-mono text-base font-medium tabular-nums text-[#141413]">
          {formatINR(product.price)}
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onSelect(product, source)}
            aria-label={`View details for ${product.name}`}
            className="min-h-10 cursor-pointer rounded-lg border border-[#E6E2DA] px-3 py-2 text-xs font-medium text-[#44403C] transition-colors duration-150 hover:border-[#141413] hover:text-[#141413] whitespace-nowrap shrink-0"
          >
            Details
          </button>
          <button
            type="button"
            onClick={() => {
              void onInteract(product, 'add_to_cart', source);
            }}
            className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg bg-[#141413] px-3.5 py-2 text-xs font-medium text-[#FAF9F6] transition-colors duration-150 hover:bg-[#9A3412] whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add to Cart
          </button>
        </div>
      </div>
    </article>
  );
}
