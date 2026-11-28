export type InteractionType = 'view' | 'click' | 'like' | 'add_to_cart' | 'purchase';

export type InteractionSource = 'catalog' | 'recommended' | 'feed' | 'similar' | 'popular';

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
  finalScore: number;
}

export interface RecommendationItem {
  product: Product;
  score: number;
  explanation: string;
  strategy: 'hybrid' | 'cold_start' | 'similar';
  breakdown: ScoreBreakdown;
}

export interface RecommendationsResponse {
  userId: string;
  isNewUser: boolean;
  cacheHit: boolean;
  algorithm: string;
  formulaDescription: string;
  recommendations: RecommendationItem[];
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
