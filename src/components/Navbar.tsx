import { Heart, ShoppingBag, Sparkles } from 'lucide-react';

interface NavbarProps {
  activeView: 'storefront' | 'analytics';
  onNavigate: (view: 'storefront' | 'analytics', anchorId?: string) => void;
  cartCount: number;
  wishlistCount: number;
  onOpenCart: () => void;
}

type NavLink = {
  label: string;
  view: 'storefront' | 'analytics';
  anchor?: string;
};

const NAV_LINKS: NavLink[] = [
  { label: 'For You', view: 'storefront', anchor: 'for-you' },
  { label: 'Catalog', view: 'storefront', anchor: 'catalog' },
  { label: 'Feed', view: 'storefront', anchor: 'feed' },
  { label: 'Dashboard', view: 'analytics' },
];

export function Navbar({
  activeView,
  onNavigate,
  cartCount,
  wishlistCount,
  onOpenCart,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 border-b border-[#E6E2DA] bg-[#FAF9F6]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-6 sm:px-6 sm:py-4">
        <a
          href="#top"
          onClick={(event) => {
            event.preventDefault();
            onNavigate('storefront', 'top');
          }}
          className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg transition-opacity hover:opacity-80"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#141413] text-[#FAF9F6]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="font-display text-sm font-semibold tracking-tight text-[#141413] whitespace-nowrap sm:text-xl">
            Atelier <span className="hidden min-[400px]:inline">Curated</span>
          </span>
        </a>

        <nav aria-label="Primary navigation" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => {
            const isActive =
              (link.view === 'analytics' && activeView === 'analytics') ||
              (link.view === 'storefront' && activeView === 'storefront' && link.anchor === 'for-you');
            return (
              <button
                key={link.label}
                type="button"
                onClick={() => onNavigate(link.view, link.anchor)}
                aria-current={isActive ? 'page' : undefined}
                className={`min-h-10 cursor-pointer rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 whitespace-nowrap ${
                  isActive
                    ? 'bg-[#F2F0EB] text-[#141413]'
                    : 'text-[#57534E] hover:bg-[#F2F0EB] hover:text-[#141413]'
                } ${link.view === 'analytics' && activeView === 'analytics' ? 'text-[#9A3412]' : ''}`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('storefront', 'wishlist')}
            aria-label={`Wishlist, ${wishlistCount} saved products`}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-[#E6E2DA] bg-white px-2.5 py-2 text-sm font-medium text-[#141413] transition-colors duration-150 hover:border-[#141413] sm:px-3"
          >
            <Heart className="h-4 w-4 text-[#9A3412]" aria-hidden="true" />
            <span className="hidden sm:inline">Wishlist</span>
            <span className="font-mono tabular-nums">{wishlistCount}</span>
          </button>
          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Shopping cart, ${cartCount} items`}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg bg-[#141413] px-2.5 py-2 text-sm font-medium text-[#FAF9F6] transition-colors duration-150 hover:bg-[#2C2C2A] sm:px-4"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Cart</span>
            <span className="tabular-nums">({cartCount})</span>
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="scrollbar-compact flex gap-2 overflow-x-auto border-t border-[#E6E2DA] px-3 py-2 md:hidden"
      >
        {NAV_LINKS.map((link) => {
          const isActive =
            (link.view === 'analytics' && activeView === 'analytics') ||
            (link.view === 'storefront' && activeView === 'storefront' && link.anchor === 'for-you');
          return (
            <button
              key={link.label}
              type="button"
              onClick={() => onNavigate(link.view, link.anchor)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-10 cursor-pointer whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-medium transition-colors duration-150 ${
                isActive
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
