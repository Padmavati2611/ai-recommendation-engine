import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Heart,
  RotateCcw,
  Search,
  Sparkles,
  User,
} from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { ApiError, api } from './api/client.ts';
import { Navbar } from './components/Navbar.tsx';
import { EmptyState, ErrorPanel, SectionHeading, SkeletonGrid } from './components/ui.tsx';
import { useDebouncedValue } from './hooks/useDebouncedValue.ts';
import {
  RecommendationFeedback,
  type FeedbackDraft,
  type FeedbackStatus,
} from './components/RecommendationFeedback.tsx';
import { ProductCard } from './components/ProductCard.tsx';

const AnalyticsDashboard = lazy(() =>
  import('./components/AnalyticsDashboard.tsx').then((module) => ({
    default: module.AnalyticsDashboard,
  })),
);
const CartDrawer = lazy(() =>
  import('./components/CartDrawer.tsx').then((module) => ({ default: module.CartDrawer })),
);
const ProductDetailModal = lazy(() =>
  import('./components/ProductDetailModal.tsx').then((module) => ({
    default: module.ProductDetailModal,
  })),
);
const ShoppingAssistant = lazy(() =>
  import('./components/ShoppingAssistant.tsx').then((module) => ({
    default: module.ShoppingAssistant,
  })),
);
const Wishlist = lazy(() =>
  import('./components/Wishlist.tsx').then((module) => ({ default: module.Wishlist })),
);
import {
  AnalyticsSummary,
  CartItem,
  FeedResponse,
  FeedbackStats,
  InteractionSource,
  InteractionType,
  Product,
  RecommendationItem,
  RecommendationPreferences,
  RecommendationRequest,
  RecommendationsResponse,
  UserPersona,
} from './types.ts';
import { formatINR } from './utils/currency.ts';

const CATEGORIES = ['All', 'Audio', 'Workspace', 'Home & Living', 'Carry & Travel'] as const;
const WISHLIST_STORAGE_KEY = 'ai-recommendation-wishlist';

type PreferenceForm = {
  category: string;
  interests: string;
  maxPrice: string;
  minRating: string;
  excludeInteracted: boolean;
};

type FeedbackEntry = {
  status: FeedbackStatus;
  helpful?: boolean;
  error?: string | null;
};

const EMPTY_PREFERENCE_FORM: PreferenceForm = {
  category: 'All',
  interests: '',
  maxPrice: '',
  minRating: '',
  excludeInteracted: false,
};

const EMPTY_PREFERENCES: RecommendationPreferences = {
  categories: [],
  interests: [],
  maxPrice: null,
  minRating: null,
  excludeInteracted: false,
};

function validatePreferenceForm(form: PreferenceForm):
  | { ok: true; value: RecommendationPreferences }
  | { ok: false; message: string } {
  if (!CATEGORIES.includes(form.category as (typeof CATEGORIES)[number])) {
    return { ok: false, message: 'Choose a valid category.' };
  }

  const seen = new Set<string>();
  const interests: string[] = [];
  for (const raw of form.interests.split(',')) {
    const token = raw.trim();
    if (!token) continue;
    if (token.length < 2 || token.length > 40) {
      return { ok: false, message: 'Each interest must be between 2 and 40 characters.' };
    }
    const key = token.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    interests.push(token);
    if (interests.length > 8) {
      return { ok: false, message: 'Enter at most 8 interests.' };
    }
  }

  const maxPrice = form.maxPrice.trim() ? Number(form.maxPrice) : null;
  if (maxPrice != null && (!Number.isFinite(maxPrice) || maxPrice < 0 || maxPrice > 1_000_000)) {
    return { ok: false, message: 'Maximum price must be between 0 and 1,000,000.' };
  }

  const minRating = form.minRating.trim() ? Number(form.minRating) : null;
  if (minRating != null && (!Number.isFinite(minRating) || minRating < 0 || minRating > 5)) {
    return { ok: false, message: 'Minimum rating must be between 0 and 5.' };
  }

  return {
    ok: true,
    value: {
      categories: form.category === 'All' ? [] : [form.category],
      interests,
      maxPrice,
      minRating,
      excludeInteracted: form.excludeInteracted,
    },
  };
}

function buildRecommendationRequest(
  userId: string,
  preferences: RecommendationPreferences,
  k = 6,
): RecommendationRequest {
  return {
    user_id: userId,
    k,
    categories: preferences.categories,
    interests: preferences.interests,
    maxPrice: preferences.maxPrice,
    minRating: preferences.minRating,
    excludeInteracted: preferences.excludeInteracted,
  };
}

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
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 250);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [sortBy, setSortBy] = useState<string>('popular');

  const [recData, setRecData] = useState<RecommendationsResponse | null>(null);
  const [loadingRecs, setLoadingRecs] = useState(true);
  const [recommendationsError, setRecommendationsError] = useState<string | null>(null);
  const [submittingRecs, setSubmittingRecs] = useState(false);
  const [preferenceForm, setPreferenceForm] = useState<PreferenceForm>(EMPTY_PREFERENCE_FORM);
  const [submittedPreferences, setSubmittedPreferences] =
    useState<RecommendationPreferences | null>(null);
  const activePreferencesRef = useRef<RecommendationPreferences>(EMPTY_PREFERENCES);
  const lastValidRequestRef = useRef<RecommendationRequest | null>(null);
  const productRequestRef = useRef(0);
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
  const [assistantOpen, setAssistantOpen] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  const [feedbackStats, setFeedbackStats] = useState<FeedbackStats | null>(null);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackByProduct, setFeedbackByProduct] = useState<Record<string, FeedbackEntry>>({});
  const feedbackInFlightRef = useRef<Set<string>>(new Set());
  const feedbackSavedRef = useRef<Set<string>>(new Set());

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
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      showToast('Wishlist could not be saved on this device.');
    }
  }, [wishlist, showToast]);

  const fetchUsers = useCallback(async () => {
    try {
      const data = await api.getUsers();
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch {
      setUsers([]);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    const requestId = productRequestRef.current + 1;
    productRequestRef.current = requestId;
    setLoadingProducts(true);
    setProductsError(null);
    try {
      const data = await api.getProducts({
        q: debouncedSearchQuery,
        category: selectedCategory,
        sort: sortBy,
      });
      if (requestId === productRequestRef.current) {
        setProducts(Array.isArray(data.products) ? data.products : []);
      }
    } catch (err) {
      if (requestId === productRequestRef.current) {
        setProductsError(err instanceof Error ? err.message : 'Failed to load catalog');
      }
    } finally {
      if (requestId === productRequestRef.current) {
        setLoadingProducts(false);
      }
    }
  }, [debouncedSearchQuery, selectedCategory, sortBy]);

  const fetchRecommendationsAndFeed = useCallback(
    async (userId: string, preferences: RecommendationPreferences = activePreferencesRef.current) => {
      setLoadingRecs(true);
      setRecommendationsError(null);
      activePreferencesRef.current = preferences;
      const payload = buildRecommendationRequest(userId, preferences);
      lastValidRequestRef.current = payload;

      try {
        const [recJson, feedJson, intJson] = await Promise.all([
          api.getRecommendations(payload),
          api.getFeed(userId).catch(() => null),
          api.getInteractions(userId).catch(() => null),
        ]);

        setRecData(recJson);
        setCarouselOffset(0);

        if (feedJson) setFeedData(feedJson);
        if (intJson) {
          const liked = new Set<string>();
          for (const item of intJson.interactions ?? []) {
            if (item.interactionType === 'like') liked.add(item.productId);
          }
          setLikedIds(liked);
        }
      } catch (err) {
        setRecData(null);
        setRecommendationsError(
          err instanceof Error ? err.message : 'Failed to load recommendations',
        );
      } finally {
        setLoadingRecs(false);
      }
    },
    [],
  );

  const fetchHealth = useCallback(async () => {
    try {
      const data = await api.getHealth();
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
      const data = await api.getAnalytics(4);
      setAnalytics(data);
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoadingAnalytics(false);
    }
  }, []);

  const fetchFeedbackStats = useCallback(async () => {
    setFeedbackLoading(true);
    setFeedbackError(null);
    try {
      setFeedbackStats(await api.getFeedbackStats());
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Unable to load feedback analytics');
    } finally {
      setFeedbackLoading(false);
    }
  }, []);

  const requestRecommendations = useCallback(
    async (payload: RecommendationRequest, preferences: RecommendationPreferences) => {
      setSubmittingRecs(true);
      setLoadingRecs(true);
      setRecommendationsError(null);
      try {
        const data = await api.getRecommendations(payload);
        setRecData(data);
        setCarouselOffset(0);
        activePreferencesRef.current = preferences;
        lastValidRequestRef.current = payload;
        setSubmittedPreferences(preferences);
      } catch (err) {
        setRecommendationsError(
          err instanceof Error ? err.message : 'Failed to load recommendations',
        );
      } finally {
        setSubmittingRecs(false);
        setLoadingRecs(false);
      }
    },
    [],
  );

  const handlePreferenceSubmit = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (submittingRecs || loadingRecs) return;

    const validation = validatePreferenceForm(preferenceForm);
    if (!validation.ok) {
      setRecommendationsError(`Invalid input: ${validation.message}`);
      return;
    }

    await requestRecommendations(
      buildRecommendationRequest(activeUserId, validation.value),
      validation.value,
    );
  };

  const handleRetryRecommendations = () => {
    if (submittingRecs || loadingRecs) return;
    const payload =
      lastValidRequestRef.current ??
      buildRecommendationRequest(activeUserId, activePreferencesRef.current);
    void requestRecommendations(payload, activePreferencesRef.current);
  };

  const handleClearPreferences = async () => {
    setPreferenceForm(EMPTY_PREFERENCE_FORM);
    setSubmittedPreferences(null);
    await fetchRecommendationsAndFeed(activeUserId, EMPTY_PREFERENCES);
  };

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
      void fetchFeedbackStats();
    }
  }, [activeView, fetchAnalytics, fetchFeedbackStats]);

  const handleInteract = useCallback(
    async (
      product: Product,
      interactionType: InteractionType,
      source: InteractionSource,
    ): Promise<boolean> => {
      try {
        await api.postInteraction({
          user_id: activeUserId,
          product_id: product.id,
          interaction_type: interactionType,
          source,
        });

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

        await Promise.all([
          fetchRecommendationsAndFeed(activeUserId, activePreferencesRef.current),
          fetchUsers(),
        ]);
        if (activeView === 'analytics') {
          void fetchAnalytics();
        }
        return true;
      } catch {
        showToast('Could not save interaction. Please retry.');
        return false;
      }
    },
    [activeUserId, activeView, fetchAnalytics, fetchRecommendationsAndFeed, fetchUsers, showToast],
  );

  const handleFeedbackSubmit = useCallback(
    async (product: Product, source: InteractionSource, draft: FeedbackDraft) => {
      if (
        feedbackInFlightRef.current.has(product.id) ||
        feedbackSavedRef.current.has(product.id)
      ) {
        return;
      }

      feedbackInFlightRef.current.add(product.id);
      setFeedbackByProduct((prev) => ({ ...prev, [product.id]: { status: 'submitting' } }));

      try {
        const result = await api.postRecommendationFeedback({
          user_id: activeUserId,
          product_id: product.id,
          helpful: draft.helpful,
          rating: draft.rating,
          comment: draft.comment,
          source,
        });
        feedbackSavedRef.current.add(product.id);
        setFeedbackByProduct((prev) => ({
          ...prev,
          [product.id]: { status: 'saved', helpful: result.feedback.helpful },
        }));
        showToast(`Feedback saved for ${product.name} — ranking updated`);
        const refreshes: Promise<unknown>[] = [
          fetchRecommendationsAndFeed(activeUserId, activePreferencesRef.current),
        ];
        if (activeView === 'analytics') refreshes.push(fetchFeedbackStats());
        await Promise.all(refreshes);
      } catch (err) {
        const duplicate = err instanceof ApiError && err.status === 409;
        const message = err instanceof Error ? err.message : 'Could not save feedback. Please retry.';
        if (duplicate) feedbackSavedRef.current.add(product.id);
        setFeedbackByProduct((prev) => ({
          ...prev,
          [product.id]: { status: 'error', error: message },
        }));
        showToast(
          duplicate
            ? 'Feedback already saved for this recommendation.'
            : 'Could not save feedback. Please retry.',
        );
      } finally {
        feedbackInFlightRef.current.delete(product.id);
      }
    },
    [activeUserId, activeView, fetchFeedbackStats, fetchRecommendationsAndFeed, showToast],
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
    try {
      await api.deleteInteractions(activeUserId);
      setLikedIds(new Set());
      await Promise.all([
        fetchRecommendationsAndFeed(activeUserId, activePreferencesRef.current),
        fetchUsers(),
      ]);
      showToast(`Cleared history for ${activeUserId} — showing cold-start fallback`);
    } catch {
      showToast('Could not clear history. Please retry.');
    }
  };

  const handleCheckout = async (): Promise<boolean> => {
    let saved = 0;
    let failed = 0;
    for (const item of cart) {
      try {
        await api.postInteraction({
          user_id: activeUserId,
          product_id: item.product.id,
          interaction_type: 'purchase',
          source: 'catalog',
        });
        saved += 1;
      } catch {
        failed += 1;
      }
    }

    await Promise.all([
      fetchRecommendationsAndFeed(activeUserId, activePreferencesRef.current),
      fetchUsers(),
    ]);
    if (activeView === 'analytics') {
      void fetchAnalytics();
    }

    if (failed > 0) {
      showToast(`Saved ${saved} purchase(s); ${failed} failed. Cart kept for retry.`);
      return false;
    }
    setCart([]);
    return true;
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

  const renderRecommendationFeedback = (
    item: RecommendationItem,
    source: InteractionSource,
  ) => {
    const state = feedbackByProduct[item.product.id] ?? { status: 'idle' as FeedbackStatus };
    return (
      <RecommendationFeedback
        productName={item.product.name}
        status={state.status}
        savedHelpful={state.helpful}
        error={state.error}
        onSubmit={(draft) => handleFeedbackSubmit(item.product, source, draft)}
      />
    );
  };

  return (
    <div id="top" className="min-h-screen bg-[#FAF9F6] text-[#141413]">
      <a
        href="#main-content"
        className="sr-only rounded-lg bg-[#141413] px-4 py-2 text-sm font-medium text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-60"
      >
        Skip to main content
      </a>
      <Navbar
        activeView={activeView}
        onNavigate={handleNavigate}
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        onOpenCart={() => setCartOpen(true)}
      />

      {activeView === 'analytics' ? (
        <main id="main-content">
          <Suspense
            fallback={
              <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
                <SkeletonGrid count={4} columns={4} compact label="Loading analytics dashboard" />
              </div>
            }
          >
            <AnalyticsDashboard
              analytics={analytics}
              loading={loadingAnalytics}
              error={analyticsError}
              feedbackStats={feedbackStats}
              feedbackLoading={feedbackLoading}
              feedbackError={feedbackError}
              onRefresh={() => void fetchAnalytics()}
              onRefreshFeedback={() => void fetchFeedbackStats()}
              onNavigateToStorefront={(anchor) => handleNavigate('storefront', anchor)}
              onOpenCart={() => setCartOpen(true)}
              onOpenAssistant={() => setAssistantOpen(true)}
            />
          </Suspense>
        </main>
      ) : (
        <main id="main-content">
          {/* Editorial Split Hero */}
          <section className="border-b border-[#E6E2DA] bg-white">
            <div className="mx-auto grid max-w-7xl grid-cols-1 items-stretch gap-7 px-4 py-8 sm:px-6 sm:py-10 lg:grid-cols-12 lg:py-14">
              <div className="flex flex-col justify-center lg:col-span-6">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-[#9A3412] uppercase">
                  Atelier Curated · Intelligent Product Discovery
                </p>
                <h1 className="mt-3 max-w-xl font-display text-3xl font-semibold leading-[1.12] tracking-tight text-[#141413] text-balance sm:text-4xl lg:text-5xl">
                  Thoughtful objects, matched to how you work and live.
                </h1>
                <p className="mt-4 max-w-lg text-sm leading-relaxed text-[#57534E] sm:text-base">
                  Browse studio audio, precision desk hardware, warm homeware, and travel carry. Every view, like, and purchase refines our hybrid vector and collaborative recommendation engine in real time.
                </p>

                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
                  <a
                    href="#for-you"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#141413] px-5 py-3 text-sm font-medium text-[#FAF9F6] transition-colors duration-150 hover:bg-[#9A3412] whitespace-nowrap"
                  >
                    Explore Recommended for You
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => handleNavigate('analytics')}
                    className="min-h-11 cursor-pointer rounded-lg border border-[#E6E2DA] bg-white px-5 py-3 text-sm font-medium text-[#141413] transition-colors duration-150 hover:border-[#141413] whitespace-nowrap"
                  >
                    Open Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigate('storefront', 'wishlist')}
                    className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#E6E2DA] bg-white px-5 py-3 text-sm font-medium text-[#141413] transition-colors duration-150 hover:border-[#141413] whitespace-nowrap"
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
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                  className="h-64 w-full object-cover sm:h-96 lg:h-full lg:min-h-80"
                />
              </div>
            </div>
          </section>

          {/* Active User Persona Switcher Bar (Workspace Toolbar) */}
          <section className="border-b border-[#E6E2DA] bg-[#F2F0EB]/60">
            <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 md:flex-row md:items-center md:justify-between">
              <div className="flex min-w-0 items-start gap-2.5 text-sm">
                <User className="mt-0.5 h-4 w-4 text-[#9A3412] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <span className="font-medium text-[#141413]">Active Shopper Profile:</span>{' '}
                  <span className="text-[#57534E]">
                    {activePersona?.description ?? 'Switch profiles to test personalization vs. new-user fallback.'}
                  </span>
                </div>
              </div>

              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <div className="scrollbar-compact flex w-full min-w-0 items-center gap-1 overflow-x-auto rounded-lg bg-[#E6E2DA]/70 p-1 sm:w-auto sm:flex-wrap">
                  {users.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => setActiveUserId(u.id)}
                      aria-pressed={activeUserId === u.id}
                      className={`min-h-9 cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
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
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-[#E6E2DA] bg-white px-3 py-1.5 text-xs font-medium text-[#57534E] transition-colors hover:border-[#141413] hover:text-[#141413] whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    Reset History
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Recommended for You Carousel */}
          <section id="for-you" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
            <SectionHeading
              id="for-you-heading"
              eyebrow="Personalised for you"
              title={
                recData?.isNewUser
                  ? 'Recommended for New Explorers'
                  : `Recommended for ${activePersona?.name ?? activeUserId}`
              }
              description={
                recData?.isNewUser
                  ? 'No browsing history yet — showing popular and top-rated picks. Like or view any item to personalize.'
                  : recData?.formulaDescription ??
                    'Hybrid TF-IDF content, semantic vector cosine, and collaborative filtering.'
              }
              action={
                recData && recData.recommendations.length > 3 ? (
                  <div className="flex items-center gap-2" aria-label="Recommendation carousel controls">
                    <button
                      type="button"
                      aria-label="Previous recommendations"
                      disabled={carouselOffset === 0}
                      onClick={() => setCarouselOffset((prev) => Math.max(0, prev - 1))}
                      className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#141413] transition-colors hover:border-[#141413] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" aria-hidden="true" />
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
                      className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-[#E6E2DA] bg-white text-[#141413] transition-colors hover:border-[#141413] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : undefined
              }
            />

            <form
              onSubmit={(event) => void handlePreferenceSubmit(event)}
              className="mt-6 rounded-xl border border-[#E6E2DA] bg-white p-4 sm:p-6"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
                <label className="flex w-full flex-col gap-1.5 text-xs font-medium text-[#57534E] sm:w-40 sm:flex-1">
                  Category
                  <select
                    value={preferenceForm.category}
                    onChange={(e) =>
                      setPreferenceForm((prev) => ({ ...prev, category: e.target.value }))
                    }
                    disabled={submittingRecs || loadingRecs}
                    className="min-h-10 w-full cursor-pointer rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#141413] focus:outline-none disabled:opacity-60"
                  >
                    {CATEGORIES.map((category) => (
                      <option key={category} value={category}>
                        {category === 'All' ? 'All categories' : category}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex w-full flex-col gap-1.5 text-xs font-medium text-[#57534E] sm:w-56 sm:flex-[2]">
                  Interests (comma separated)
                  <input
                    type="text"
                    value={preferenceForm.interests}
                    onChange={(e) =>
                      setPreferenceForm((prev) => ({ ...prev, interests: e.target.value }))
                    }
                    placeholder="wireless, travel, walnut"
                    disabled={submittingRecs || loadingRecs}
                    className="min-h-10 w-full rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="flex w-full flex-col gap-1.5 text-xs font-medium text-[#57534E] sm:w-36">
                  Max price (₹)
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={preferenceForm.maxPrice}
                    onChange={(e) =>
                      setPreferenceForm((prev) => ({ ...prev, maxPrice: e.target.value }))
                    }
                    placeholder="Any"
                    disabled={submittingRecs || loadingRecs}
                    className="min-h-10 w-full rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="flex w-full flex-col gap-1.5 text-xs font-medium text-[#57534E] sm:w-32">
                  Min rating
                  <input
                    type="number"
                    min="0"
                    max="5"
                    step="0.1"
                    value={preferenceForm.minRating}
                    onChange={(e) =>
                      setPreferenceForm((prev) => ({ ...prev, minRating: e.target.value }))
                    }
                    placeholder="Any"
                    disabled={submittingRecs || loadingRecs}
                    className="min-h-10 w-full rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none disabled:opacity-60"
                  />
                </label>

                <label className="flex min-h-10 items-center gap-2 text-xs text-[#57534E] sm:pb-2">
                  <input
                    type="checkbox"
                    checked={preferenceForm.excludeInteracted}
                    onChange={(e) =>
                      setPreferenceForm((prev) => ({
                        ...prev,
                        excludeInteracted: e.target.checked,
                      }))
                    }
                    disabled={submittingRecs || loadingRecs}
                    className="h-4 w-4 cursor-pointer accent-[#9A3412]"
                  />
                  Exclude viewed
                </label>

                <div className="flex w-full flex-wrap gap-2 sm:ml-auto sm:w-auto">
                  <button
                    type="submit"
                    disabled={submittingRecs || loadingRecs}
                    className="min-h-10 flex-1 cursor-pointer rounded-lg bg-[#141413] px-5 py-2 text-sm font-medium text-[#FAF9F6] transition-colors duration-150 hover:bg-[#9A3412] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
                  >
                    {submittingRecs ? 'Loading recommendations…' : 'Get Recommendations'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleClearPreferences()}
                    disabled={submittingRecs || loadingRecs}
                    className="min-h-10 flex-1 cursor-pointer rounded-lg border border-[#E6E2DA] bg-white px-4 py-2 text-sm font-medium text-[#57534E] transition-colors duration-150 hover:border-[#141413] hover:text-[#141413] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60 sm:flex-none"
                  >
                    Clear
                  </button>
                </div>
              </div>

              {submittedPreferences && (
                <div
                  aria-label="Applied recommendation filters"
                  className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#F0EDE6] pt-3 text-xs text-[#78716C]"
                >
                  <span className="font-medium text-[#57534E]">Applied filters:</span>
                  {submittedPreferences.categories.length === 0 &&
                  submittedPreferences.interests.length === 0 &&
                  submittedPreferences.maxPrice == null &&
                  submittedPreferences.minRating == null &&
                  !submittedPreferences.excludeInteracted ? (
                    <span className="rounded-md bg-[#F2F0EB] px-2 py-1">All items</span>
                  ) : (
                    <>
                      {submittedPreferences.categories.map((category) => (
                        <span key={category} className="rounded-md bg-[#F2F0EB] px-2 py-1">
                          {category}
                        </span>
                      ))}
                      {submittedPreferences.interests.map((interest) => (
                        <span key={interest} className="rounded-md bg-[#F2F0EB] px-2 py-1">
                          {interest}
                        </span>
                      ))}
                      {submittedPreferences.maxPrice != null && (
                        <span className="rounded-md bg-[#F2F0EB] px-2 py-1">
                          Under {formatINR(submittedPreferences.maxPrice)}
                        </span>
                      )}
                      {submittedPreferences.minRating != null && (
                        <span className="rounded-md bg-[#F2F0EB] px-2 py-1">
                          {submittedPreferences.minRating}+ rating
                        </span>
                      )}
                      {submittedPreferences.excludeInteracted && (
                        <span className="rounded-md bg-[#F2F0EB] px-2 py-1">Exclude viewed</span>
                      )}
                    </>
                  )}
                </div>
              )}
            </form>

            {recommendationsError ? (
              <ErrorPanel
                title="Recommendations could not be loaded."
                message={recommendationsError}
                onRetry={handleRetryRecommendations}
              />
            ) : loadingRecs ? (
              <SkeletonGrid count={3} label="Loading recommendations" />
            ) : recData && recData.recommendations.length === 0 ? (
              <EmptyState
                icon={<Sparkles className="h-6 w-6" aria-hidden="true" />}
                title="No recommendations found. Try changing your preferences."
                description="Widen the category, remove an interest, or clear your filters."
                actionLabel="Clear preferences"
                onAction={() => void handleClearPreferences()}
              />
            ) : (
              <>
                {recData && !loadingRecs && (
                  <p
                    role="status"
                    className="mt-5 inline-flex items-center gap-2 rounded-full bg-[#ECFDF5] px-3 py-1.5 text-xs font-medium text-[#065F46]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#16A34A]" aria-hidden="true" />
                    {recData.recommendations.length} recommendations ready
                    {recData.cacheHit ? ' (cached)' : ' (fresh from backend)'} · ranked by the hybrid engine.
                  </p>
                )}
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
                      feedback={renderRecommendationFeedback(
                        item,
                        recData?.isNewUser ? 'popular' : 'recommended',
                      )}
                      onSelect={handleSelectProduct}
                      onToggleWishlist={handleToggleWishlist}
                      onInteract={handleInteract}
                    />
                  ))}
                </div>
              </>
            )}
          </section>

          {/* Interactive Product Catalog */}
          <section id="catalog" className="border-t border-[#E6E2DA] bg-white">
            <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
              <SectionHeading
                id="catalog-heading"
                eyebrow="Explore the catalogue"
                title="Product Catalog"
                description="Search, filter, or interact with any product to feed the recommendation engine."
                action={
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                    <div className="relative w-full sm:w-64">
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
                        className="min-h-11 w-full rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] py-2 pl-9 pr-3 text-sm text-[#141413] placeholder:text-[#78716C] focus:border-[#141413] focus:outline-none"
                      />
                    </div>

                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value)}
                      aria-label="Sort products"
                      className="min-h-11 w-full cursor-pointer rounded-lg border border-[#E6E2DA] bg-[#FAF9F6] px-3 py-2 text-sm text-[#141413] focus:border-[#141413] focus:outline-none sm:w-auto"
                    >
                      <option value="popular">Sort: Most Popular</option>
                      <option value="rating">Sort: Highest Rated</option>
                      <option value="price_asc">Price: Low to High</option>
                      <option value="price_desc">Price: High to Low</option>
                    </select>
                  </div>
                }
              />

              <div className="scrollbar-compact mt-6 flex items-center gap-1.5 overflow-x-auto pb-5 sm:flex-wrap">
                {CATEGORIES.map((category) => (
                  <button
                    key={category}
                    type="button"
                    onClick={() => setSelectedCategory(category)}
                    aria-pressed={selectedCategory === category}
                    className={`min-h-10 cursor-pointer rounded-lg px-3.5 py-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                      selectedCategory === category
                        ? 'bg-[#141413] text-[#FAF9F6]'
                        : 'bg-[#F2F0EB] text-[#44403C] hover:bg-[#E6E2DA]'
                    }`}
                  >
                    {category}
                  </button>
                ))}
                {searchQuery !== debouncedSearchQuery && (
                  <span className="ml-auto text-xs text-[#78716C]" role="status">
                    Searching…
                  </span>
                )}
              </div>

              {productsError ? (
                <ErrorPanel
                  title="Error loading products."
                  message={productsError}
                  onRetry={() => void fetchProducts()}
                  className="mt-8"
                />
              ) : loadingProducts ? (
                <SkeletonGrid count={6} label="Loading product catalog" className="mt-8" />
              ) : products.length === 0 ? (
                <EmptyState
                  icon={<Search className="h-6 w-6" aria-hidden="true" />}
                  title="No matching products found"
                  description="Try adjusting your search query or switching categories."
                  actionLabel="Reset filters"
                  onAction={() => {
                    setSearchQuery('');
                    setSelectedCategory('All');
                  }}
                />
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
            <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-12">
              <SectionHeading
                id="feed-heading"
                eyebrow="Live personalisation"
                title="Personalized Feed"
                description="Live blend of trending releases, your recent activity, and semantically similar items."
              />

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
                          className="flex min-h-16 w-full cursor-pointer items-center gap-3.5 rounded-lg px-2 py-3 text-left transition-colors duration-150 hover:bg-white"
                        >
                          <img
                            src={item.product.image}
                            alt={item.product.name}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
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
                            className="flex min-h-16 w-full cursor-pointer items-center gap-3.5 rounded-lg px-2 py-3 text-left transition-colors duration-150 hover:bg-white"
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
                          className="flex min-h-16 w-full cursor-pointer items-center gap-3.5 rounded-lg px-2 py-3 text-left transition-colors duration-150 hover:bg-white"
                        >
                          <img
                            src={item.product.image}
                            alt={item.product.name}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            decoding="async"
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

          <section id="wishlist" className="border-t border-[#E6E2DA] bg-white">
            <Suspense
              fallback={
                <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
                  <SkeletonGrid count={3} compact label="Loading wishlist" />
                </div>
              }
            >
              <Wishlist
                products={wishlist}
                onRemove={handleRemoveWishlist}
                onSelect={(product) => handleSelectProduct(product, 'catalog')}
                onExplore={() => handleNavigate('storefront', 'catalog')}
              />
            </Suspense>
          </section>
        </main>
      )}

      <footer className="border-t border-[#E6E2DA] bg-white">
        <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-4 px-4 py-8 text-xs leading-relaxed text-[#78716C] sm:flex-row sm:items-center sm:px-6">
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
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <button
              type="button"
              onClick={() => handleNavigate('analytics')}
              className="min-h-9 cursor-pointer transition-colors hover:text-[#141413]"
            >
              Open Dashboard
            </button>
            <a
              href="/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center transition-colors hover:text-[#141413]"
            >
              REST API Docs
            </a>
            <a
              href="/health"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-9 items-center transition-colors hover:text-[#141413]"
            >
              Health Endpoint
            </a>
          </div>
        </div>
      </footer>

      <Suspense fallback={null}>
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
        open={assistantOpen}
        onOpenChange={setAssistantOpen}
        userId={activeUserId}
        isWishlisted={(productId) => wishlistIds.has(productId)}
        onViewProduct={(product) => handleSelectProduct(product, 'recommended')}
        onAddToCart={(product) => {
          void handleInteract(product, 'add_to_cart', 'recommended');
        }}
        onToggleWishlist={(product) => handleToggleWishlist(product, 'recommended')}
      />
      </Suspense>

      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-28 right-4 left-4 z-50 flex min-h-11 items-center rounded-xl bg-[#141413] px-4 py-3 text-xs font-medium leading-relaxed text-[#FAF9F6] shadow-xl sm:top-auto sm:right-36 sm:bottom-6 sm:left-auto sm:max-w-sm"
        >
          {toastMessage}
        </div>
      )}
    </div>
  );
}
