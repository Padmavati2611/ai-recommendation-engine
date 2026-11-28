import { Heart, ShoppingBag } from 'lucide-react';

interface NavbarProps {
  activeView: 'storefront' | 'analytics';
  onNavigate: (view: 'storefront' | 'analytics', anchorId?: string) => void;
  cartCount: number;
  wishlistCount: number;
  onOpenCart: () => void;
}

export function Navbar({
  activeView,
  onNavigate,
  cartCount,
  wishlistCount,
  onOpenCart,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#E6E2DA] bg-[#FAF9F6]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-6 py-4">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('storefront', 'top');
          }}
          className="font-display text-xl font-semibold tracking-tight text-[#141413] whitespace-nowrap shrink-0"
        >
          Atelier Curated
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#57534E]">
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'for-you')}
            className={`cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 hover:text-[#141413] ${
              activeView === 'storefront' ? 'text-[#141413]' : ''
            }`}
          >
            For You
          </button>
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'catalog')}
            className="cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 hover:text-[#141413]"
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'feed')}
            className="cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 hover:text-[#141413]"
          >
            Feed
          </button>
          <button
            type="button"
            onClick={() => onNavigate('analytics')}
            className={`cursor-pointer transition-colors duration-150 whitespace-nowrap shrink-0 hover:text-[#141413] ${
              activeView === 'analytics'
                ? 'text-[#9A3412] underline decoration-[#9A3412] underline-offset-4'
                : ''
            }`}
          >
            Analytics
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'wishlist')}
            aria-label={`Wishlist, ${wishlistCount} saved products`}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E6E2DA] bg-white px-3 py-2 text-sm font-medium text-[#141413] transition-colors duration-150 hover:border-[#141413] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] whitespace-nowrap shrink-0"
          >
            <Heart className="h-4 w-4 text-[#9A3412]" aria-hidden="true" />
            <span className="hidden sm:inline">Wishlist</span>
            <span className="font-mono tabular-nums">♡ {wishlistCount}</span>
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#141413] px-4 py-2 text-sm font-medium text-[#FAF9F6] transition-colors duration-150 hover:bg-[#2C2C2A] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9A3412] whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="tabular-nums">Cart ({cartCount})</span>
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex gap-2 overflow-x-auto border-t border-[#E6E2DA] px-4 py-2 md:hidden"
      >
        {[
          { label: 'For You', view: 'storefront' as const, anchor: 'for-you' },
          { label: 'Catalog', view: 'storefront' as const, anchor: 'catalog' },
          { label: 'Feed', view: 'storefront' as const, anchor: 'feed' },
          { label: 'Analytics', view: 'analytics' as const },
        ].map((link) => {
          const active =
            (link.view === 'analytics' && activeView === 'analytics') ||
            (link.view === 'storefront' && activeView === 'storefront');
          return (
            <button
              key={link.label}
              type="button"
              onClick={() => onNavigate(link.view, link.anchor)}
              className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium ${
                active
                  ? 'bg-[#141413] text-[#FAF9F6]'
                  : 'bg-[#F2F0EB] text-[#57534E] hover:bg-[#E6E2DA]'
              }`}
            >
              {link.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
