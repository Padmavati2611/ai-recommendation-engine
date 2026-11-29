import { ArrowRight, Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Product } from '../types.ts';
import { formatINR } from '../utils/currency.ts';
import { EmptyState, SectionHeading } from './ui.tsx';

interface WishlistProps {
  products: Product[];
  onRemove: (product: Product) => void;
  onSelect: (product: Product) => void;
  onExplore: () => void;
}

interface WishlistItemProps {
  product: Product;
  onRemove: (product: Product) => void;
  onSelect: (product: Product) => void;
}

function WishlistItem({ product, onRemove, onSelect }: WishlistItemProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-[#E6E2DA] bg-white shadow-xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_-14px_rgba(20,20,19,0.18)]">
      <button
        type="button"
        onClick={() => onSelect(product)}
        aria-label={`View ${product.name}`}
        className="block aspect-4/3 w-full cursor-pointer overflow-hidden bg-[#F2F0EB]"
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
          <span className="flex h-full w-full flex-col items-center justify-center gap-1 px-4 text-center">
            <span className="font-display text-base font-semibold text-[#141413]">
              {product.name}
            </span>
            <span className="text-xs text-[#78716C]">{product.category}</span>
          </span>
        )}
      </button>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <p className="text-xs text-[#78716C]">{product.category}</p>
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="mt-1.5 block cursor-pointer text-left font-display text-lg font-semibold leading-snug text-[#141413] transition-colors hover:text-[#9A3412]"
        >
          {product.name}
        </button>
        <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[#57534E]">
          {product.description}
        </p>

        <p className="mt-auto pt-4 font-mono text-base font-medium tabular-nums text-[#141413]">
          {formatINR(product.price)}
        </p>

        <div className="mt-4 flex gap-2 border-t border-[#F0EDE6] pt-4">
          <button
            type="button"
            onClick={() => onSelect(product)}
            className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E6E2DA] px-3 py-2 text-xs font-medium text-[#44403C] transition-colors duration-150 hover:border-[#141413] hover:text-[#141413] whitespace-nowrap"
          >
            <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
            View Product
          </button>
          <button
            type="button"
            onClick={() => onRemove(product)}
            aria-label={`Remove ${product.name} from wishlist`}
            title="Remove from Wishlist"
            className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E6E2DA] px-3 py-2 text-xs font-medium text-[#78716C] transition-colors duration-150 hover:border-[#9A3412] hover:text-[#9A3412] whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Remove</span>
          </button>
        </div>
      </div>
    </article>
  );
}

export function Wishlist({ products, onRemove, onSelect, onExplore }: WishlistProps) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div>
        <SectionHeading
          eyebrow="Saved for later"
          title="My Wishlist"
          description="Your favorite products saved in one place."
          action={
            <span className="inline-flex min-h-9 items-center rounded-full bg-[#F2F0EB] px-3 py-1.5 font-mono text-xs font-medium tabular-nums text-[#57534E]">
              {products.length} saved {products.length === 1 ? 'product' : 'products'}
            </span>
          }
        />
      </div>

      {products.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-6 w-6" aria-hidden="true" />}
          title="Your wishlist is empty"
          description="You haven't saved any products yet. Explore the catalog and click the heart icon to keep your favorites here."
          actionLabel="Explore products"
          onAction={onExplore}
          actionIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
        />
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <WishlistItem
              key={product.id}
              product={product}
              onRemove={onRemove}
              onSelect={onSelect}
            />
          ))}
        </div>
      )}
    </section>
  );
}
