import { ArrowRight, ChevronLeft, ChevronRight, Heart, RotateCcw, Search, User } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AnalyticsDashboard } from './components/AnalyticsDashboard.tsx';
import { CartDrawer } from './components/CartDrawer.tsx';
import { Navbar } from './components/Navbar.tsx';
import { ProductCard } from './components/ProductCard.tsx';
import { ProductDetailModal } from './components/ProductDetailModal.tsx';
import { ShoppingAssistant } from './components/ShoppingAssistant.tsx';
import { Wishlist } from './components/Wishlist.tsx';
import {
  AnalyticsSummary,
  CartItem,
  FeedResponse,
  InteractionSource,
  InteractionType,
  Product,
  RecommendationsResponse,
  UserPersona,
} from './types.ts';
import { formatINR } from './utils/currency.ts';

const CATEGORIES = ['All', 'Audio', 'Workspace', 'Home & Living', 'Carry & Travel'] as const;
const WISHLIST_STORAGE_KEY = 'ai-recommendation-wishlist';

function loadWishlist(): Product[] {
  try {
    const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
    if (!saved) return [];
    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter((item): item is Product => {
      if (!item || typeof item !== 'object' || typeof (item as Product).id !== 'string') {
        return false;
      }
      const id = (item as Product).id;
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<'storefront' | 'analytics'>('storefront');
  const [users, setUsers] = useState<UserPersona[]>([]);
  const [activeUserId, setActiveUserId] = useState<string>('alex_chen');

  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<string>('popular');

  const [recData, setRecData] = useState<RecommendationsResponse | null>(null);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [recommendationsError, setRecommendationsError] = useState<string | null>(null);
  const [carouselOffset, setCarouselOffset] = useState(0);
  const [apiStatus, setApiStatus] = useState<{ connected: boolean; items: number } | null>(null);

  const [feedData, setFeedData] = useState<FeedResponse | null>(null);
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [wishlist, setWishlist] = useState<Product[]>(loadWishlist);

  const [selectedProduct, setSelectedProduct] = useState<{
    product: Product;
    source: InteractionSource;
  } | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
  }, [wishlist]);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch('/api/users');
      if (!res.ok) throw new Error('Unable to load user profiles');
      const data = await res.json();
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setUsers([]);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    setProductsError(null);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set('q', searchQuery.trim());
      if (selectedCategory !== 'All') params.set('category', selectedCategory);
      params.set('sort', sortBy);

      const res = await fetch(`/api/products?${params.toString()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setProducts(Array.isArray(data.products) ? data.products : []);
    } catch (err) {
      setProductsError(err instanceof Error ? err.message : 'Failed to load catalog');
    } finally {
      setLoadingProducts(false);
    }
  }, [searchQuery, selectedCategory, sortBy]);

  const fetchRecommendationsAndFeed = useCallback(async (userId: string) => {
    setLoadingRecs(true);
    setRecommendationsError(null);
    try {
      const [recRes, feedRes, intRes] = await Promise.all([
        fetch('/api/recommendations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: userId, k: 6 }),
        }),
        fetch(`/api/feed/${encodeURIComponent(userId)}`),
        fetch(`/api/interactions/${encodeURIComponent(userId)}`),
      ]);

      if (!recRes.ok) throw new Error(`HTTP ${recRes.status}`);
      const recJson = (await recRes.json()) as RecommendationsResponse;
      setRecData(recJson);
      setCarouselOffset(0);

      if (feedRes.ok) {
        const feedJson = (await feedRes.json()) as FeedResponse;
        setFeedData(feedJson);
      }

      if (intRes.ok) {
        const intJson = await intRes.json();
        const liked = new Set<string>();
        if (Array.isArray(intJson.interactions)) {
          for (const item of intJson.interactions) {
            if (item.interactionType === 'like') {
              liked.add(item.productId);
            }
          }
        }
        setLikedIds(liked);
      }
    } catch (err) {
      setRecommendationsError(err instanceof Error ? err.message : 'Failed to load recommendations');
    } finally {
      setLoadingRecs(false);
    }
  }, []);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setApiStatus({
        connected: Boolean(data?.database?.connected),
        items: Number(data?.database?.items ?? 0),
      });
    } catch {
      setApiStatus({ connected: false, items: 0 });
    }
  }, []);

  const fetchAnalytics = useCallback(async () => {
    setLoadingAnalytics(true);
    setAnalyticsError(null);
    try {
      const res = await fetch('/api/analytics?k=4');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as AnalyticsSummary;
      setAnalytics(data);
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  useEffect(() => {
    void fetchUsers();
    void fetchHealth();
  }, [fetchUsers, fetchHealth]);

  useEffect(() => {
    void fetchProducts();
  }, [fetchProducts]);

  useEffect(() => {
    void fetchRecommendationsAndFeed(activeUserId);
  }, [activeUserId, fetchRecommendationsAndFeed]);

  useEffect(() => {
    if (activeView === 'analytics') {
      void fetchAnalytics();
    }
  }, [activeView, fetchAnalytics]);

  const handleInteract = useCallback(
    async (
      product: Product,
      interactionType: InteractionType,
      source: InteractionSource,
    ) => {
      try {
        const res = await fetch('/api/interactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            user_id: activeUserId,
            product_id: product.id,
            interaction_type: interactionType,
            source,
          }),
        });

        if (!res.ok) throw new Error('Could not record interaction');

        if (interactionType === 'like') {
          setLikedIds((prev) => {
            const next = new Set(prev);
            next.add(product.id);
            return next;
          });
          showToast(`${product.name} saved to Wishlist — recommendations updated`);
        } else if (interactionType === 'add_to_cart') {
          setCart((prev) => {
            const existing = prev.find((i) => i.product.id === product.id);
            if (existing) {
              return prev.map((i) =>
                i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i,
              );
            }
            return [...prev, { product, quantity: 1 }];
          });
          showToast(`Added ${product.name} to cart`);
        } else if (interactionType === 'purchase') {
          showToast(`Purchased ${product.name} — AI profile updated`);
        }

        await Promise.all([fetchRecommendationsAndFeed(activeUserId), fetchUsers()]);
        if (activeView === 'analytics') {
          void fetchAnalytics();
        }
      } catch {
        showToast('Could not save interaction. Please retry.');
      }
    },
    [activeUserId, activeView, fetchAnalytics, fetchRecommendationsAndFeed, fetchUsers, showToast],
  );

  const handleToggleWishlist = useCallback(
    (product: Product, source: InteractionSource) => {
      const isSaved = wishlist.some((item) => item.id === product.id);

      setWishlist((prev) => {
        if (prev.some((item) => item.id === product.id)) {
          return prev.filter((item) => item.id !== product.id);
        }
        return [...prev, product];
      });

      if (isSaved) {
        showToast(`${product.name} removed from Wishlist`);
      } else {
        void handleInteract(product, 'like', source);
      }
    },
    [handleInteract, showToast, wishlist],
  );

  const handleRemoveWishlist = useCallback(
    (product: Product) => {
      setWishlist((prev) => prev.filter((item) => item.id !== product.id));
      showToast(`${product.name} removed from Wishlist`);
    },
    [showToast],
  );

  const handleSelectProduct = useCallback(
    (product: Product, source: InteractionSource) => {
      setSelectedProduct({ product, source });
      const type: InteractionType =
        source === 'recommended' || source === 'feed' || source === 'similar' ? 'click' : 'view';
      void handleInteract(product, type, source);
    },
    [handleInteract],
  );

  const handleResetActiveUser = async () => {
    await fetch(`/api/interactions/${encodeURIComponent(activeUserId)}`, { method: 'DELETE' });
    setLikedIds(new Set());
    await Promise.all([fetchRecommendationsAndFeed(activeUserId), fetchUsers()]);
    showToast(`Cleared history for ${activeUserId} — showing cold-start fallback`);
  };

  const handleCheckout = async () => {
    for (const item of cart) {
      await fetch('/api/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: activeUserId,
          product_id: item.product.id,
          interaction_type: 'purchase',
          source: 'catalog',
        }),
      });
    }
    setCart([]);
    await Promise.all([fetchRecommendationsAndFeed(activeUserId), fetchUsers()]);
    if (activeView === 'analytics') {
      void fetchAnalytics();
    }
  };

  const handleNavigate = (view: 'storefront' | 'analytics', anchorId?: string) => {
    setActiveView(view);
    if (view === 'storefront' && anchorId) {
      window.setTimeout(() => {
        if (anchorId === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth' });
        }
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const activePersona = useMemo(
    () => users.find((u) => u.id === activeUserId),
    [users, activeUserId],
  );

  const visibleRecommendations = useMemo(() => {
    if (!recData) return [];
    const list = recData.recommendations;
    if (list.length <= 3) return list;
    return list.slice(carouselOffset, carouselOffset + 3);
  }, [recData, carouselOffset]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const wishlistIds = useMemo(() => new Set(wishlist.map((item) => item.id)), [wishlist]);

  return (
    <div id="top" className="min-h-screen bg-[#FAF9F6] text-[#141413]">
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        onOpenCart={() => setCartOpen(true)}
      />

      {activeView === 'analytics' ? (
        <AnalyticsDashboard
          analytics={analytics}
          loading={loadingAnalytics}
          error={analyticsError}
          onRefresh={() => void fetchAnalytics()}
        />
      ) : (
        <main>
          {/* Editorial Split Hero */}
          <section className="border-b border-[#E6E2DA] bg-white">
            <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-8 px-6 py-10 lg:grid-cols-12 lg:py-12">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-xs font-medium tracking-wide text-[#9A3412]">
                  Atelier Curated · Intelligent Product Discovery
                </p>
                <h1 className="mt-3 max-w-xl font-display text-4xl font-semibold leading-[1.1] tracking-tight text-[#141413] text-balance sm:text-5xl">
                  Thoughtful objects, matched to how you work and live.
                </h1>
                <p className="mt-4 max-w-lg text-base leading-relaxed text-[#57534E]">
                  Browse studio audio, precision desk hardware, warm homeware, and travel carry. Every view, like, and purchase refines our hybrid vector and collaborative recommendation engine in real time.
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-4">
                  <a
                    href="#for-you"
                    className="inline-flex items-center gap-2 rounded-lg bg-[#141413] px-5 py-3 text-sm font-medium text-[#FAF9F6] transition-colors hover:bg-[#9A3412] whitespace-nowrap"
                  >
                    Explore Recommended for You
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleNavigate('analytics')}
                    className="cursor-pointer rounded-lg border border-[#E6E2DA] bg-white px-5 py-3 text-sm font-medium text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap"
                  >
                    View Evaluation Metrics
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('storefront', 'wishlist')}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[#E6E2DA] bg-white px-5 py-3 text-sm font-medium text-[#141413] transition-colors hover:border-[#141413] whitespace-nowrap"
                  >
                    <Heart className="h-4 w-4" aria-hidden="true" />
                    Wishlist ({wishlist.length})
                  </button>
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl bg-[#F2F0EB] lg:col-span-6">
                <img
                  src="/src/assets/images/hero_curated_workspace_1795793525232.jpg"
                  alt="Minimalist studio workspace with wireless headphones, aluminum mechanical keyboard, and brass desk lamp"
                  referrerPolicy="no-referrer"
                  className="h-72 w-full object-cover sm:h-96 lg:h-full"
                />
              </div>
            </div>
          </section>

          {/* Active User Persona Switcher Bar (Workspace Toolbar) */}
          <section className="border-b border-[#E6E2DA] bg-[#F2F0EB]/60">
            <div className="mx-auto flex max-w-7xl flex-col gap-3 px-6 py-4 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2.5 text-sm">
                <User className="h-4 w-4 text-[#9A3412] shrink-0" aria-hidden="true" />
                <span className="font-medium text-[#141413]">Active Shopper Profile:</span>
                <span className="text-[#57534E]">
                  {activePersona?.description ?? 'Switch profiles to test personalization vs. new-user fallback.'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[#E6E2DA]/70 p-1">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setActiveUserId(u.id)}
                      className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        activeUserId === u.id
                          ? 'bg-white text-[#141413] shadow-xs'
                          : 'text-[#57534E] hover:text-[#141413]'
                      }`}
                    >
                      {u.name}
                      <span className="ml-1 font-mono text-[11px] tabular-nums text-[#78716C]">
                        ({u.interactionCount ?? 0})
                      </span>
                    </button>
                  ))}
                </div>

                {activePersona && (activePersona.interactionCount ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleResetActiveUser()}
                    title="Clear this user's history to test New User Cold-Start fallback"
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E2DA] bg-white px-3 py-1.5 text-xs font-medium text-[#57534E] hover:border-[#141413] hover:text-[#141413] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset History
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Recommended for You Carousel */}
          <section id="for-you" className="mx-auto max-w-7xl px-6 py-12">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
                  {recData?.isNewUser
                    ? 'Recommended for New Explorers'
                    : `Recommended for ${activePersona?.name ?? activeUserId}`}
                </h2>
                <p className="mt-1.5 text-sm text-[#57534E]">
                  {recData?.isNewUser
                    ? 'No browsing history yet — showing popular and top-rated picks. Like or view any item to personalize.'
                    : recData?.formulaDescription ?? 'Hybrid TF-IDF content, semantic vector cosine, and collaborative filtering.'}
                </p>
              </div>

              {recData && recData.recommendations.length > 3 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Previous recommendations"
                    disabled={carouselOffset === 0}
                    onClick={() => setCarouselOffset((prev) => Math.max(0, prev - 1))}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#141413] hover:border-[#141413] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next recommendations"
                    disabled={carouselOffset >= recData.recommendations.length - 3}
                    onClick={() =>
                      setCarouselOffset((prev) =>
                        Math.min(recData.recommendations.length - 3, prev + 1),
                      )
                    }
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#141413] hover:border-[#141413] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {recommendationsError ? (
              <div className="mt-6 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-6 text-sm text-[#991B1B]">
                Error loading recommendations: {recommendationsError}
              </div>
            ) : loadingRecs ? (
              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-96 animate-pulse rounded-xl bg-[#F2F0EB]" />
                ))}
              </div>
            ) : (
              <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {visibleRecommendations.map((item) => (
                  <ProductCard
                    key={item.product.id}
                    product={item.product}
                    source={recData?.isNewUser ? 'popular' : 'recommended'}
                    explanation={item.explanation}
                    score={item.score}
                    breakdown={item.breakdown}
                    isWishlisted={wishlistIds.has(item.product.id)}
                    onSelect={handleSelectProduct}
                    onToggleWishlist={handleToggleWishlist}
                    onInteract={handleInteract}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Interactive Product Catalog */}
          <section id="catalog" className="border-t border-[#E6E2DA] bg-white">
            <div className="mx-auto max-w-7xl px-6 py-12">
              <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
                    Product Catalog
                  </h2>
                  <p className="mt-1 text-sm text-[#57534E]">
                    Search, filter, or interact with any product to feed the recommendation engine.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative min-w-55 flex-1 sm:flex-initial">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search products or specs..."
                      aria-label="Search products"
                      className="w-full rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] py-2 pl-9 pr-3 text-sm text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none"
                    />
                  </div>

                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Sort products"
                    className="cursor-pointer rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#141413] focus:outline-none"
                  >
                    <option value="popular">Sort: Most Popular</option>
                    <option value="rating">Sort: Highest Rated</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                  </select>
                </div>
              </div>

              {/* Category Filter Tabs */}
              <div className="mt-6 flex flex-wrap items-center gap-1.5 border-b border-[#E6E2DA] pb-5">
                {CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    className={`cursor-pointer rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      selectedCategory === category
                        ? 'bg-[#141413] text-[#FAF9F6]'
                        : 'bg-[#F2F0EB] text-[#44403C] hover:bg-[#E6E2DA]'
                    }`}
                  >
                    {category}
                  </button>
                ))}
              </div>

              {productsError ? (
                <div className="mt-8 rounded-xl border border-[#DC2626]/30 bg-[#FEF2F2] p-6 text-sm text-[#991B1B]">
                  Error loading products: {productsError}
                </div>
              ) : loadingProducts ? (
                <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <div key={i} className="h-96 animate-pulse rounded-xl bg-[#F2F0EB]" />
                  ))}
                </div>
              ) : products.length === 0 ? (
                <div className="mt-8 rounded-xl border border-[#E6E2DA] bg-[#FAF9F6] p-12 text-center">
                  <p className="font-display text-lg font-medium text-[#141413]">
                    No matching products found
                  </p>
                  <p className="mt-1 text-sm text-[#57534E]">
                    Try adjusting your search query or switching categories.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('All');
                    }}
                    className="mt-4 cursor-pointer rounded-lg bg-[#141413] px-4 py-2 text-xs font-medium text-white hover:bg-[#2C2C2A]"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      source="catalog"
                      isWishlisted={wishlistIds.has(product.id)}
                      onSelect={handleSelectProduct}
                      onToggleWishlist={handleToggleWishlist}
                      onInteract={handleInteract}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Personalized Feed Section */}
          <section id="feed" className="border-t border-[#E6E2DA] bg-[#FAF9F6]">
            <div className="mx-auto max-w-7xl px-6 py-12">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E6E2DA] pb-5">
                <div>
                  <h2 className="font-display text-2xl font-semibold tracking-tight text-[#141413] sm:text-3xl">
                    Personalized Feed
                  </h2>
                  <p className="mt-1 text-sm text-[#57534E]">
                    Live blend of trending releases, your recent activity, and semantically similar items.
                  </p>
                </div>
              </div>

              {feedData && (
                <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-3">
                  {/* Column 1: Popular Right Now */}
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#141413]">
                      Popular Right Now
                    </h3>
                    <div className="mt-4 divide-y divide-[#E6E2DA]">
                      {feedData.popular.map((item) => (
                        <button
                          key={item.product.id}
                          type="button"
                          onClick={() => handleSelectProduct(item.product, 'feed')}
                          className="flex w-full cursor-pointer items-center gap-3.5 py-3 text-left transition-colors hover:bg-white/70"
                        >
                          <img
                            src={item.product.image}
                            alt={item.product.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-16 rounded-lg bg-[#F2F0EB] object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-display text-sm font-semibold text-[#141413]">
                              {item.product.name}
                            </div>
                            <div className="mt-0.5 text-xs text-[#78716C]">
                              {item.product.category} ·{' '}
                              <span className="font-mono tabular-nums">{formatINR(item.product.price)}</span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Column 2: Recently Viewed */}
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#141413]">
                      Recently Viewed
                    </h3>
                    {feedData.recentlyViewed.length === 0 ? (
                      <p className="mt-4 text-sm text-[#78716C]">
                        No items viewed yet by this profile. Click any product above to build your history.
                      </p>
                    ) : (
                      <div className="mt-4 divide-y divide-[#E6E2DA]">
                        {feedData.recentlyViewed.map((product) => (
                          <button
                            key={product.id}
                            type="button"
                            onClick={() => handleSelectProduct(product, 'feed')}
                            className="flex w-full cursor-pointer items-center gap-3.5 py-3 text-left transition-colors hover:bg-white/70"
                          >
                            <img
                              src={product.image}
                              alt={product.name}
                              referrerPolicy="no-referrer"
                              className="h-14 w-16 rounded-lg bg-[#F2F0EB] object-cover shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-display text-sm font-semibold text-[#141413]">
                                {product.name}
                              </div>
                              <div className="mt-0.5 text-xs text-[#78716C]">
                                {product.category} ·{' '}
                                <span className="font-mono tabular-nums">{formatINR(product.price)}</span>
                              </div>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Column 3: Similar to Latest Activity */}
                  <div>
                    <h3 className="font-display text-base font-semibold text-[#141413]">
                      {feedData.similarToLatest.anchorProduct
                        ? `Similar to ${feedData.similarToLatest.anchorProduct.name}`
                        : 'Similar Discovery'}
                    </h3>
                    <div className="mt-4 divide-y divide-[#E6E2DA]">
                      {feedData.similarToLatest.items.map((item) => (
                        <button
                          key={item.product.id}
                          type="button"
                          onClick={() => handleSelectProduct(item.product, 'similar')}
                          className="flex w-full cursor-pointer items-center gap-3.5 py-3 text-left transition-colors hover:bg-white/70"
                        >
                          <img
                            src={item.product.image}
                            alt={item.product.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-16 rounded-lg bg-[#F2F0EB] object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-display text-sm font-semibold text-[#141413]">
                              {item.product.name}
                            </div>
                            <div className="mt-0.5 text-xs text-[#78716C]">
                              <span className="font-mono tabular-nums text-[#9A3412]">
                                {Math.round(item.score * 100)}% vector match
                              </span>{' '}
                              · <span className="font-mono tabular-nums">{formatINR(item.product.price)}</span>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Phase 8 - Wishlist Feature */}
          <section id="wishlist" className="border-t border-[#E6E2DA] bg-white">
            <Wishlist
              products={wishlist}
              onRemove={handleRemoveWishlist}
              onSelect={(product) => handleSelectProduct(product, 'catalog')}
              onExplore={() => handleNavigate('storefront', 'catalog')}
            />
          </section>
        </main>
      )}

      <footer className="border-t border-[#E6E2DA] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-6 py-8 text-xs text-[#78716C] sm:flex-row sm:items-center">
          <span>
            Atelier Curated — AI Recommendation Engine ·{' '}
            <span className={apiStatus?.connected ? 'text-[#065F46]' : 'text-[#991B1B]'}>
              {apiStatus?.connected
                ? `API + SQLite connected (${apiStatus.items} items)`
                : apiStatus
                  ? 'API / SQLite unavailable'
                  : 'Checking API…'}
            </span>
          </span>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => handleNavigate('analytics')}
              className="cursor-pointer hover:text-[#141413]"
            >
              Evaluation Dashboard
            </button>
            <a href="/docs" target="_blank" rel="noreferrer" className="hover:text-[#141413]">
              REST API Docs
            </a>
            <a href="/health" target="_blank" rel="noreferrer" className="hover:text-[#141413]">
              Health Endpoint
            </a>
          </div>
        </div>
      </footer>

      <ProductDetailModal
        product={selectedProduct?.product ?? null}
        source={selectedProduct?.source ?? 'catalog'}
        isWishlisted={selectedProduct ? wishlistIds.has(selectedProduct.product.id) : false}
        onClose={() => setSelectedProduct(null)}
        onSelectSimilar={(prod) => handleSelectProduct(prod, 'similar')}
        onToggleWishlist={(product) =>
          handleToggleWishlist(product, selectedProduct?.source ?? 'catalog')
        }
        onInteract={handleInteract}
      />

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onUpdateQty={(productId, delta) => {
          setCart((prev) =>
            prev
              .map((item) =>
                item.product.id === productId
                  ? { ...item, quantity: item.quantity + delta }
                  : item,
              )
              .filter((item) => item.quantity > 0),
          );
        }}
        onRemove={(productId) => {
          setCart((prev) => prev.filter((item) => item.product.id !== productId));
        }}
        onCheckout={handleCheckout}
      />

      <ShoppingAssistant
        userId={activeUserId}
        isWishlisted={(productId) => wishlistIds.has(productId)}
        onViewProduct={(product) => handleSelectProduct(product, 'recommended')}
        onAddToCart={(product) => {
          void handleInteract(product, 'add_to_cart', 'recommended');
        }}
        onToggleWishlist={(product) => handleToggleWishlist(product, 'recommended')}
      />

      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-lg border border-[#141413] bg-[#141413] px-4 py-2.5 text-xs font-medium text-[#FAF9F6] shadow-lg"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
