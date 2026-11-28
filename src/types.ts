export type InteractionType = 'view' | 'click' | 'like' | 'rating' | 'add_to_cart' | 'purchase';
export type InteractionSource = 'catalog' | 'recommended' | 'feed' | 'similar' | 'popular';

export interface RecommendationFeedbackInput {
  user_id: string;
  product_id: string;
  helpful: boolean;
  rating?: number | null;
  comment?: string | null;
  source?: InteractionSource;
}

export interface RecommendationFeedbackItem {
  id: string;
  userId: string;
  productId: string;
  helpful: boolean;
  rating: number | null;
  comment: string | null;
  source: InteractionSource;
  timestamp: string;
}

export interface FeedbackProductStats {
  productId: string;
  productName: string;
  category: string;
  total: number;
  helpful: number;
  notHelpful: number;
  averageRating: number | null;
  positivePercent: number;
}

export interface FeedbackStats {
  total: number;
  helpful: number;
  notHelpful: number;
  positivePercent: number;
  averageRating: number | null;
  products: FeedbackProductStats[];
}

export interface Product {
  id: string;
  name: string;
  category: 'Audio' | 'Workspace' | 'Home & Living' | 'Carry & Travel';
  price: number;
  rating: number;
  reviewCount: number;
  description: string;
  specs: string[];
  tags: string[];
  image: string;
  stockStatus: 'In Stock' | 'Limited Run';
  popularityScore: number;
}

export interface UserPersona {
  id: string;
  name: string;
  label: string;
  description: string;
  interactionCount?: number;
}

export interface ScoreBreakdown {
  contentScore: number;
  semanticScore: number;
  collaborativeScore: number;
  popularityScore: number;
  feedbackAdjustment?: number;
  finalScore: number;
}

export interface RecommendationItem {
  product: Product;
  score: number;
  explanation: string;
  strategy: 'hybrid' | 'cold_start' | 'similar';
  breakdown: ScoreBreakdown;
}

export interface Interaction {
  id: string;
  userId: string;
  productId: string;
  interactionType: InteractionType;
  source: InteractionSource;
  timestamp: string;
  rating?: number | null;
}

export interface InteractionInput {
  user_id: string;
  product_id: string;
  interaction_type: InteractionType;
  source?: InteractionSource;
  rating?: number;
}

export interface RecommendationPreferences {
  categories: string[];
  interests: string[];
  maxPrice: number | null;
  minRating: number | null;
  excludeInteracted: boolean;
}

export interface RecommendationRequest extends Partial<RecommendationPreferences> {
  user_id: string;
  k?: number;
}

export interface HealthResponse {
  status: string;
  service: string;
  api?: string;
  database: {
    connected: boolean;
    users?: number;
    items?: number;
    interactions?: number;
    path?: string;
  };
  cache?: { hits: number; misses: number; hitRate: number; size: number };
  error?: string;
}

export interface ProductsResponse {
  total: number;
  categories: string[];
  products: Product[];
}

export interface UsersResponse {
  users: UserPersona[];
}

export interface InteractionsResponse {
  userId: string;
  total: number;
  interactions: Interaction[];
}

export interface SimilarRecommendationsResponse {
  productId: string;
  cacheHit: boolean;
  recommendations: RecommendationItem[];
}

export interface RecommendationsResponse {
  userId: string;
  isNewUser: boolean;
  cacheHit: boolean;
  algorithm: string;
  formulaDescription: string;
  recommendations: RecommendationItem[];
  appliedFilters?: RecommendationPreferences | null;
  matchedPreferences?: number;
}

export interface FeedResponse {
  userId: string;
  isNewUser: boolean;
  cacheHit?: boolean;
  recommended: RecommendationItem[];
  popular: RecommendationItem[];
  recentlyViewed: Product[];
  similarToLatest: {
    anchorProduct: Product | null;
    items: RecommendationItem[];
  };
}

export interface AnalyticsSummary {
  totalProducts: number;
  totalUsers: number;
  activeUsers: number;
  totalInteractions: number;
  recommendationRequests: number;
  cacheHits: number;
  cacheMisses: number;
  cacheHitRate: number;
  recommendationCtr: number;
  evaluation: {
    k: number;
    evaluatedUsers: number;
    precisionAtK: number;
    recallAtK: number;
    f1AtK: number;
    catalogCoverage: number;
    methodology: string;
  };
  popularCategories: Array<{
    category: string;
    interactions: number;
    productCount: number;
    sharePercent: number;
  }>;
  interactionBreakdown: Record<InteractionType, number>;
  recentInteractions: Array<{
    id: string;
    userId: string;
    productId: string;
    productName: string;
    interactionType: InteractionType;
    source: InteractionSource;
    timestamp: string;
  }>;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type AssistantMode = 'ai' | 'catalog';

export interface AssistantChatMessage {
  role: 'user' | 'assistant';
  content: string;
  products?: Product[];
  mode?: AssistantMode;
  notice?: string;
}

export interface AssistantResponse {
  reply: string;
  products: Product[];
  mode: AssistantMode;
  filters: {
    maxPrice?: number;
    minPrice?: number;
    categories?: string[];
    minRating?: number;
  };
  notice?: string;
}
