import { Check, Heart, ShoppingBag, Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../api/client.ts';
import type { InteractionSource, InteractionType, Product, RecommendationItem } from '../types.ts';
import { formatINR } from '../utils/currency.ts';

interface ProductDetailModalProps {
  product: Product | null;
  source: InteractionSource;
  isWishlisted: boolean;
  onClose: () => void;
  onSelectSimilar: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onInteract: (
    product: Product,
    type: InteractionType,
    source: InteractionSource,
  ) => Promise<boolean>;
}

export function ProductDetailModal({
  product,
  source,
  isWishlisted,
  onClose,
  onSelectSimilar,
  onToggleWishlist,
  onInteract,
}: ProductDetailModalProps) {
  const [similar, setSimilar] = useState<RecommendationItem[]>([]);
  const [loadingSimilar, setLoadingSimilar] = useState(false);
  const [purchasedNotice, setPurchasedNotice] = useState(false);

  useEffect(() => {
    if (!product) return;
    let cancelled = false;
    setPurchasedNotice(false);
    setLoadingSimilar(true);

    api
      .getSimilarRecommendations(product.id, 3)
      .then((data) => {
        if (!cancelled) setSimilar(Array.isArray(data.recommendations) ? data.recommendations : []);
      })
      .catch(() => {
        if (!cancelled) setSimilar([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSimilar(false);
      });

    return () => {
      cancelled = true;
    };
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, onClose]);

  if (!product) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[#141413]/50 p-2 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={onClose}
    >
      <div
        className="relative max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-t-2xl border border-[#E6E2DA] bg-[#FAF9F6] shadow-2xl sm:max-h-[90vh] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-3 top-3 z-10 flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#141413] transition-colors hover:bg-[#F2F0EB] sm:right-4 sm:top-4"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="grid grid-cols-1 md:grid-cols-2">
          <div className="aspect-4/3 md:aspect-auto bg-[#F2F0EB]">
            <img
              src={product.image}
              alt={product.name}
              referrerPolicy="no-referrer"
              decoding="async"
              className="h-full w-full object-cover"
            />
          </div>

          <div className="flex flex-col justify-between p-4 sm:p-6 md:p-8">
            <div>
              <div className="flex items-center gap-2 text-xs text-[#78716C]">
                <span>{product.category}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#141413]">
                  <Star className="h-3.5 w-3.5 fill-[#B45309] text-[#B45309]" aria-hidden="true" />
                  {product.rating.toFixed(1)} ({product.reviewCount} reviews)
                </span>
                <span aria-hidden="true">·</span>
                <span>{product.stockStatus}</span>
              </div>

              <h2 className="mt-2 font-display text-2xl font-semibold text-[#141413]">
                {product.name}
              </h2>
              <p className="mt-2 font-mono text-2xl font-medium tabular-nums text-[#141413]">
                {formatINR(product.price)}
              </p>

              <p className="mt-4 text-sm leading-relaxed text-[#44403C]">
                {product.description}
              </p>

              <div className="mt-5 border-t border-[#E6E2DA] pt-4">
                <h3 className="text-xs font-semibold tracking-wide text-[#78716C]">
                  Key Specifications
                </h3>
                <ul className="mt-2.5 grid grid-cols-1 gap-2 text-xs text-[#44403C] sm:grid-cols-2">
                  {product.specs.map((spec) => (
                    <li key={spec} className="flex items-center gap-1.5">
                      <Check className="h-3.5 w-3.5 text-[#9A3412] shrink-0" aria-hidden="true" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mt-6 space-y-3 border-t border-[#E6E2DA] pt-5">
              {purchasedNotice && (
                <div className="rounded-lg border border-[#16A34A]/30 bg-[#ECFDF5] px-3 py-2 text-xs font-medium text-[#166534]">
                  Purchase recorded — your AI recommendations have been updated.
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    void onInteract(product, 'add_to_cart', source);
                  }}
                  className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#141413] px-5 py-2.5 text-sm font-medium text-[#FAF9F6] transition-colors hover:bg-[#2C2C2A] whitespace-nowrap"
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  Add to Cart
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const saved = await onInteract(product, 'purchase', source);
                    if (saved) setPurchasedNotice(true);
                  }}
                  className="min-h-11 cursor-pointer rounded-lg border border-[#9A3412] bg-[#9A3412] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#7C2D12] whitespace-nowrap"
                >
                  Buy Now
                </button>

                <button
                  type="button"
                  onClick={() => onToggleWishlist(product)}
                  aria-label={
                    isWishlisted
                      ? `Remove ${product.name} from wishlist`
                      : `Add ${product.name} to wishlist`
                  }
                  aria-pressed={isWishlisted}
                  className={`inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] ${
                    isWishlisted
                      ? 'border-[#9A3412] bg-[#9A3412] text-white hover:bg-[#7C2D12]'
                      : 'border-[#E6E2DA] bg-white text-[#141413] hover:border-[#141413]'
                  }`}
                >
                  <Heart className={`h-4 w-4 ${isWishlisted ? 'fill-current' : ''}`} />
                  <span className="hidden sm:inline">
                    {isWishlisted ? 'Saved' : 'Save to Wishlist'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-[#E6E2DA] bg-white p-4 sm:p-6 md:p-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
            <h3 className="font-display text-lg font-semibold text-[#141413]">
              Similar Products
            </h3>
            <span className="text-xs text-[#78716C]">
              Ranked via TF-IDF & semantic vector cosine similarity
            </span>
          </div>

          {loadingSimilar ? (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-36 animate-pulse rounded-lg bg-[#F2F0EB]" />
              ))}
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              {similar.map((item) => (
                <button
                  key={item.product.id}
                  type="button"
                  onClick={() => onSelectSimilar(item.product)}
                  className="flex cursor-pointer flex-col rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] p-3 text-left transition-colors hover:border-[#141413]"
                >
                  <div className="aspect-4/3 w-full overflow-hidden rounded-md bg-[#F2F0EB]">
                    <img
                      src={item.product.image}
                      alt={item.product.name}
                       referrerPolicy="no-referrer"
                       loading="lazy"
                       decoding="async"
                       className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-[#78716C]">
                    <span>{item.product.category}</span>
                    <span className="font-mono tabular-nums text-[#9A3412]">
                      {Math.round(item.score * 100)}% similar
                    </span>
                  </div>
                  <div className="mt-1 font-display text-sm font-semibold text-[#141413]">
                    {item.product.name}
                  </div>
                  <div className="mt-0.5 font-mono text-xs tabular-nums text-[#44403C]">
                    {formatINR(item.product.price)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
