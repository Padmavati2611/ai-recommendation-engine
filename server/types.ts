export type InteractionType = 'view' | 'click' | 'like' | 'rating' | 'add_to_cart' | 'purchase';

export type InteractionSource = 'catalog' | 'recommended' | 'feed' | 'similar' | 'popular';

export type FeedbackSource = InteractionSource;

export interface FeedbackInput {
  userId: string;
  productId: string;
  helpful: boolean;
  rating?: number | null;
  comment?: string | null;
  source?: FeedbackSource;
}

export interface FeedbackItem {
  id: string;
  userId: string;
  productId: string;
  helpful: boolean;
  rating: number | null;
  comment: string | null;
  source: FeedbackSource;
  timestamp: string;
}

export interface FeedbackProductStats {
  productId: string;
  productName: string;
  category: Product['category'];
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
  semanticVector: number[];
}

export interface Interaction {
  id: string;
  userId: string;
  productId: string;
  interactionType: InteractionType;
  source: InteractionSource;
  rating?: number | null;
  timestamp: string;
}

export interface UserPersona {
  id: string;
  name: string;
  label: string;
  description: string;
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

export interface AppliedRecommendationFilters {
  categories: string[];
  interests: string[];
  maxPrice: number | null;
  minRating: number | null;
  excludeInteracted: boolean;
}

export interface RecommendationsResponse {
  userId: string;
  isNewUser: boolean;
  cacheHit: boolean;
  algorithm: string;
  formulaDescription: string;
  recommendations: RecommendationItem[];
  appliedFilters?: AppliedRecommendationFilters;
  matchedPreferences?: number;
}

export interface FeedResponse {
  userId: string;
  isNewUser: boolean;
  recommended: RecommendationItem[];
  popular: RecommendationItem[];
  recentlyViewed: Product[];
  similarToLatest: {
    anchorProduct: Product | null;
    items: RecommendationItem[];
  };
}

export interface CategoryMetric {
  category: string;
  interactions: number;
  productCount: number;
  sharePercent: number;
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
  popularCategories: CategoryMetric[];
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

export type AssistantRole = 'user' | 'assistant';

export interface AssistantChatMessage {
  role: AssistantRole;
  content: string;
}

export interface AssistantProduct {
  id: string;
  name: string;
  category: Product['category'];
  price: number;
  rating: number;
  reviewCount: number;
  description: string;
  image: string;
  stockStatus: Product['stockStatus'];
}

export type AssistantIntent = 'recommend' | 'compare' | 'interests' | 'general';

export interface AssistantFilters {
  intent: AssistantIntent;
  maxPrice?: number;
  minPrice?: number;
  categories: Product['category'][];
  minRating?: number;
  studentFocus?: boolean;
  unsupportedDomain?: string;
  keywords: string[];
}

export type AssistantMode = 'ai' | 'catalog';

export interface AssistantResponse {
  reply: string;
  products: AssistantProduct[];
  mode: AssistantMode;
  filters: Omit<AssistantFilters, 'keywords' | 'intent'>;
  notice?: string;
}
